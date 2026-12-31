"""Label text → mentions: normalise Turkish text, split the ingredient list, separate 'may contain' statements."""
import re
import tomllib
import unicodedata
from dataclasses import dataclass, field
from functools import cache

from . import config
from .config import PATTERNS_FILE

_TR_LOWER = str.maketrans({"I": "ı", "İ": "i"})
_TR_ASCII = str.maketrans("çğıöşüâîû", "cgiosuaiu")
_SPELLINGS = {}                             # "c" → "cç": every letter that folds to it
for _letter, _plain in _TR_ASCII.items():
    _SPELLINGS[chr(_plain)] = _SPELLINGS.get(chr(_plain), chr(_plain)) + chr(_letter)
_EITHER = {letter: f"[{letters}]" for letters in _SPELLINGS.values() for letter in letters}
_PERCENT = re.compile(r"%\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*%")
_E_CODE = re.compile(r"^e\s*-?\s*(\d{3,4})\s*([a-z])?(?:\s*\(?([ivx]+)\)?)?$")
_NEGATION_GAP = r"[\s,;:—–-]+"            # "glutensiz değil", "glutensiz — değildir"
_DECIMAL_COMMA = re.compile(r"(?<=\d),(?=\d+\s*%)|(?<=%\d),(?=\d)|(?<=%\d\d),(?=\d)|(?<=% \d),(?=\d)|(?<=% \d\d),(?=\d)")   # "4,5%", "%4,5"
_MARKUP = re.compile(r"[\"'“”‘’*•·_]")
_SPACED_E_NUMBER = re.compile(r"\be\s*-?\s*\d")             # same shape e_code reads
_LINE_END_HYPHEN = re.compile(r"(?P<before>[^\W\d_])[-‐\u00ad][ \t]*\r?\n[ \t]*(?P<after>[^\W\d_]+)")


def _lower(text: str) -> str:
    return text.translate(_TR_LOWER).lower()


def fold(norm: str) -> str:
    """Normalised text without Turkish letters: "buğday" → "bugday"."""
    return norm.translate(_TR_ASCII)


def _fold_header(text: str) -> str:
    return _lower(text).translate(_TR_ASCII)


def normalize(text: str) -> str:
    """Turkish-aware lower case; drop percentages, quotes and edge punctuation; collapse spaces."""
    s = _lower(unicodedata.normalize("NFC", text))
    s = _PERCENT.sub(" ", s)
    s = re.sub(r"[(\[]\s*[)\]]", " ", s)          # parentheses left empty after removing a percentage
    s = _MARKUP.sub(" ", s)
    s = re.sub(r"\s+", " ", s)
    if s.count("(") != s.count(")"):          # leftovers of a broken parenthesis: "su)" → "su"
        s = s.replace("(", " ").replace(")", " ")
        s = re.sub(r"\s+", " ", s)
    return s.strip(" .;:-")


@dataclass(frozen=True)
class _Patterns:
    header: re.Pattern
    instruction: re.Pattern
    instruction_vocabulary: frozenset[str]
    instruction_phrase: re.Pattern
    claims: dict[str, re.Pattern]
    named_sources: dict[str, str]        # folded word or phrase → concept
    named_source: re.Pattern
    named_source_blocker: re.Pattern
    negated_claim: re.Pattern
    may_contain_verb: "_WarningVerb"
    may_contain_prefix: re.Pattern
    list_conjunction: re.Pattern
    contains: re.Pattern
    denial: re.Pattern
    qualifier: re.Pattern
    plural_suffix: re.Pattern
    plural_exceptions: frozenset[str]
    noise: re.Pattern
    foreign_plural: re.Pattern
    foreign: tuple["_ForeignStatements", ...]


def _alternatives(phrases):
    """Matches with or without Turkish letters ("içerebilir", "icerebilir", and "ıcerebılır" from capitals)."""
    escaped = [r"\s+".join("".join(_EITHER.get(ch, re.escape(ch)) for ch in word) for word in phrase.split())
               for phrase in phrases]
    return "(?:" + "|".join(escaped) + ")" if escaped else r"(?!)"


def _within_edits(word: str, target: str, limit: int) -> bool:
    """Levenshtein distance ≤ limit."""
    if abs(len(word) - len(target)) > limit:
        return False
    row = list(range(len(target) + 1))
    for i, a in enumerate(word, 1):
        previous, row[0] = row[0], i
        for j, b in enumerate(target, 1):
            previous, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, previous + (a != b))
    return row[-1] <= limit


class _WarningVerb:
    """Finds "içerebilir" the way a compiled pattern does, also misread ("ierebili", "icerebilr"). The first letter must
    be right, so "verebilir" is another word. Only warnings get this tolerance: reading one too many raises risk,
    while a tolerant claim ("glutensiz") would lower it."""
    _WORD = re.compile(r"(?<=\s)[^\W\d_]+\b")

    def __init__(self, verbs):
        self.verbs = verbs

    def finditer(self, text, start=0):
        for match in self._WORD.finditer(text, start):
            word = fold(match[0])
            if any(word[:1] == verb[:1] and _within_edits(word, verb, config.WARNING_VERB_MAX_EDITS) for verb in self.verbs):
                yield match

    def search(self, text, start=0):
        return next(self.finditer(text, start), None)


@dataclass(frozen=True)
class _ForeignStatements:
    """How one language writes "may contain" and "contains" on a pack."""
    may_contain: re.Pattern
    contains: re.Pattern
    denial: re.Pattern
    conjunction: re.Pattern
    article: re.Pattern
    forms: dict[str, str]


_FOREIGN_KEYS = {"may_contain", "contains", "denials", "conjunctions", "articles"}
_SLOT = "{}"


def _compile_foreign(language: str, values: dict) -> _ForeignStatements:
    if not isinstance(values, dict) or not _FOREIGN_KEYS <= values.keys() <= _FOREIGN_KEYS | {"forms"}:
        raise ValueError(f"foreign.{language}: expected {', '.join(sorted(_FOREIGN_KEYS))}, optionally forms")
    if not all(isinstance(p, str) and p.count(_SLOT) == 1 for key in ("may_contain", "contains") for p in values[key]):
        raise ValueError(f"foreign.{language}: each sentence needs one {_SLOT}")

    def sentences(key):
        shapes = []
        for phrase in values[key]:
            before, after = (part.strip() for part in phrase.split(_SLOT))
            shapes.append(rf"{_alternatives([_lower(before)])}\b\s*:?\s*(?=\S)#{_alternatives([_lower(after)]) if after else ''}\s*$")
        # "#" marks the list; each shape has its own group because a pattern cannot repeat a group name.
        return re.compile("|".join(shape.replace("#", "(.+?)", 1) for shape in shapes))

    return _ForeignStatements(
        may_contain=re.compile(rf"\b(?:{sentences('may_contain').pattern})"),
        contains=re.compile(rf"^\s*(?:{sentences('contains').pattern})"),
        denial=re.compile(rf"\b{_alternatives(map(_lower, values['denials']))}\b"),
        conjunction=re.compile(rf"\s+{_alternatives(map(_lower, values['conjunctions']))}\s+"),
        article=re.compile(rf"^(?:{_alternatives(map(_lower, values['articles']))}\s+)+"),
        forms={normalize(form): name for form, name in values.get("forms", {}).items()},
    )


PATTERN_KEYS = ("foreign", "foreign_plural_suffixes", "headers", "claims", "claim_suffixes", "negations", "may_contain_verbs", "may_contain_prefix",
                "list_conjunctions", "contains_verbs", "denial_verbs", "qualifiers", "plural_suffixes", "plural_exceptions", "noise_extra_letters",
                "instruction_markers", "instruction_words", "named_sources", "named_source_blockers")


@cache
def load_patterns() -> _Patterns:
    with config.patterns_path().open("rb") as f:
        return compile_patterns(tomllib.load(f))


def compile_patterns(values: dict) -> _Patterns:
    """Raises KeyError, TypeError, ValueError or re.error when the file's values have the wrong shape."""
    def phrases(value, key):
        if not isinstance(value, list) or not all(isinstance(v, str) and v.strip() for v in value):
            raise ValueError(f"{key}: a list of non-blank strings is expected")

    for key in PATTERN_KEYS:
        if key == "foreign":
            if not isinstance(values[key], dict):
                raise ValueError("foreign: a table of languages is expected")
        elif key in ("claims", "named_sources"):
            if not isinstance(values[key], dict) or not values[key]:
                raise ValueError(f"{key}: a table of phrase lists is expected")
            for code, items in values[key].items():
                phrases(items, f"{key}.{code}")
        elif key == "noise_extra_letters":
            if not isinstance(values[key], str):
                raise ValueError(f"{key}: a string is expected")
        elif key != "plural_exceptions" or values[key]:
            phrases(values[key], key)

    def words(key):
        return _alternatives(map(normalize, values[key]))

    headers = _alternatives(map(_fold_header, values["headers"]))
    suffixes, negations = words("claim_suffixes"), words("negations")
    claims = {
        code: re.compile(rf"{_alternatives(map(normalize, phrases))}(?: {suffixes})?(?P<negation>{_NEGATION_GAP}{negations})?")
        for code, phrases in values["claims"].items()
    }
    extra_letters = re.escape(values["noise_extra_letters"])
    return _Patterns(
        header=re.compile(rf"\b{headers}\s*:\s*"),
        instruction=re.compile(rf"\b{words('instruction_markers')}\b"),
        # Markers count word by word; a multi-word instruction phrase counts only as a whole ("serin ve kuru yerde").
        instruction_vocabulary=frozenset(
            [w for phrase in values["instruction_markers"] for w in fold(normalize(phrase)).split()]
            + [fold(normalize(p)) for p in values["instruction_words"] if " " not in p.strip()]),
        instruction_phrase=re.compile(
            rf"\b{_alternatives(normalize(p) for p in values['instruction_words'] if ' ' in p.strip())}\b"),
        claims=claims,
        named_sources={fold(normalize(word)): concept_id for concept_id, names in values["named_sources"].items() for word in names},
        named_source=re.compile(rf"\b{_alternatives(normalize(w) for names in values['named_sources'].values() for w in names)}\b"),
        named_source_blocker=re.compile(rf"\b{words('named_source_blockers')}\b"),
        negated_claim=re.compile(
            rf"\b{_alternatives(normalize(p) for phrases in values['claims'].values() for p in phrases)}"
            rf"(?: {suffixes})?{_NEGATION_GAP}{negations}\b"),
        may_contain_verb=_WarningVerb([fold(normalize(verb)) for verb in values["may_contain_verbs"]]),
        may_contain_prefix=re.compile(rf"\b{words('may_contain_prefix')}\b"),
        list_conjunction=re.compile(rf"\s+{words('list_conjunctions')}\s+"),
        contains=re.compile(rf"(.+?)\s+{words('contains_verbs')}"),
        denial=re.compile(rf"(?:^|\s){words('denial_verbs')}$"),
        qualifier=re.compile(rf"\b{words('qualifiers')}\b"),
        plural_suffix=re.compile(rf"{words('plural_suffixes')}$"),
        plural_exceptions=frozenset(map(normalize, values["plural_exceptions"])),
        noise=re.compile(rf"[\d\s.,/()\[\]-]*[a-z{extra_letters}]?"),
        foreign_plural=re.compile(rf"(?<=\w\w\w\w\w){words('foreign_plural_suffixes')}$"),
        foreign=tuple(_compile_foreign(language, table) for language, table in values["foreign"].items()),
    )


def reload_patterns() -> None:
    load_patterns.cache_clear()


def e_code(norm: str):
    """'e 102', 'e-102', 'e450(i)' → 'E102', 'E450'; None if not an E-number."""
    m = _E_CODE.match(norm)
    if not m:
        return None
    return "E" + m.group(1) + (m.group(2) or "").upper()


@dataclass
class Mention:
    raw: str
    norm: str
    kind: str = "ingredient"          # ingredient | may_contain
    parent: str = ""                  # head text when the mention sits inside parentheses
    children: list = field(default_factory=list)
    declared: bool = False            # came from an allergen statement ("buğday içerir"), not a bare qualifier
    unmarked: bool = False            # a warning without "eser miktarda": where it starts is a guess


@dataclass
class Claim:
    code: str
    text: str
    negated: bool


def _join_hyphenated(text: str, patterns: _Patterns) -> str:
    """"buğ-⏎day" → "buğday". The hyphen stays before a conjunction ("mono-⏎ve digliseritler") and where the letter case
    changes ("Glukoz-⏎Fruktoz"): there it belongs to the text."""
    def join(match):
        before, after = match.group("before", "after")
        if patterns.list_conjunction.fullmatch(f" {_lower(after)} ") or before.isupper() != after[0].isupper():
            return match[0]
        return before + after
    return _LINE_END_HYPHEN.sub(join, text)


def _drop_stray_brackets(text: str) -> str:
    """A bracket without its pair (OCR lost the other one) becomes a comma, so it cannot turn the rest of the list into
    one unreadable item. The length does not change."""
    chars, stack = list(text), []
    for index, ch in enumerate(text):
        if ch in "([":
            stack.append(index)
        elif ch in ")]":
            if stack:
                stack.pop()
            else:
                chars[index] = ","
    for index in stack:
        chars[index] = ","
    return "".join(chars)


def _sentences_and_title(text: str, patterns: _Patterns):
    """(sentences, the title that stood before the "İçindekiler" heading and is in none of them)."""
    body = _join_hyphenated(unicodedata.normalize("NFC", text).strip(), patterns)
    body = _drop_stray_brackets(body)
    sentences = _split_sentences(body)
    folded = _fold_header(body)
    header = patterns.header.search(folded, 0, len(sentences[0])) if len(folded) == len(body) else None
    # Only a title is dropped: the header must stand outside parentheses with no top-level "," or ";" and no
    # "içerir"/"içerebilir" before it. "Süt, sos (içindekiler: su)" and "Süt içerir İçindekiler: …" keep everything
    # (red line 3).
    title = normalize(sentences[0][:header.start()]) if header else ""
    if (header and not _depth(folded[:header.start()]) and not any(_top_separators(folded[:header.start()]))
            and not patterns.contains.search(title) and not patterns.may_contain_verb.search(title)):
        dropped = sentences[0][:header.start()]
        sentences[0] = sentences[0][header.end():]
        return sentences, dropped
    return sentences, ""


def _sentences(text: str, patterns: _Patterns):
    return _sentences_and_title(text, patterns)[0]


def title_of(text: str) -> str:
    """What split_label leaves out as the product's name. It can still name a source (pipeline._source_in_title)."""
    return _sentences_and_title(text, load_patterns())[1]


def _split_sentences(body: str):
    """Split after '.' or '!' followed by whitespace. Inside a closed pair of parentheses an abbreviation is kept
    ("kakao (min. %30)", "(örn. vanilin)"): there the split needs a capital letter after it, as a new sentence has.
    So a parenthesis that OCR lost, or a stray ")" later, can never swallow a real sentence ("… Süt içerebilir.")."""
    inside = [0] * (len(body) + 1)              # how many closed pairs cover each position (difference array)
    stack = []
    for index, ch in enumerate(body):
        if ch in "([":
            stack.append(index)
        elif ch in ")]" and stack:
            inside[stack.pop() + 1] += 1
            inside[index] -= 1
    for index in range(1, len(inside)):
        inside[index] += inside[index - 1]
    sentences, start = [], 0
    for match in re.finditer(r"(?<=[.!])\s+", body):
        if inside[match.start()] and not body[match.end():match.end() + 1].isupper():
            continue
        sentences.append(body[start:match.start()])
        start = match.end()
    sentences.append(body[start:])
    return sentences


def _sentence_claim(sentence: str, patterns: _Patterns) -> Claim | None:
    raw = sentence.rstrip(".!")
    norm = normalize(raw)
    for code, pattern in patterns.claims.items():
        if match := pattern.fullmatch(norm):
            return Claim(code, raw, match.group("negation") is not None)
    return None


def extract_claims(text: str) -> list[Claim]:
    patterns = load_patterns()
    return [claim for sentence in _sentences(text, patterns) if (claim := _sentence_claim(sentence, patterns))]


def _top_separators(text: str):
    """Yield commas and semicolons outside parentheses and brackets; the comma of a percentage separates nothing."""
    depth = 0
    decimals = {m.start() for m in _DECIMAL_COMMA.finditer(text)}
    for index, ch in enumerate(text):
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth = max(0, depth - 1)
        if ch in ",;" and depth == 0 and index not in decimals:
            yield index


def _depth(text: str) -> int:
    depth = 0
    for ch in text:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth = max(0, depth - 1)
    return depth


def _split_top(s: str):
    items, start = [], 0
    for index in _top_separators(s):
        items.append(s[start:index])
        start = index + 1
    items.append(s[start:])
    return [i.strip() for i in items if i.strip()]


def is_instruction(norm: str) -> bool:
    """A storage or date note ("serin yerde saklayınız"): it carries an instruction marker and every word of it is in the
    closed instruction vocabulary of dil_kaliplari.toml. Any other word, a food the dictionary does not know included,
    makes it something else (red line 3)."""
    patterns = load_patterns()
    if not patterns.instruction.search(norm) or _SPACED_E_NUMBER.search(norm):
        return False                                       # "E250 tüketiniz": an additive joined to a note by OCR
    tokens = re.findall(r"[^\W_]+", patterns.instruction_phrase.sub(" ", norm))
    # Numbers ("2027") and single letters ("(p)", "°c") are notes' noise; a token mixing both ("b12") is not.
    return all(fold(t) in patterns.instruction_vocabulary or t.isdigit() or (len(t) == 1 and t.isalpha()) for t in tokens)


def _bracket_groups(item: str):
    """"a (x) b [y] (z)" → [("a", "x"), ("b", "y,z")]: text after a closed bracket is an item of its own (its comma was
    lost, or it is a remark), and brackets in a row belong to the same head. The brackets must be balanced."""
    out, head, inner, depth, start = [], "", [], 0, 0
    for index, ch in enumerate(item):
        if ch in "([":
            if depth == 0:
                between = item[start:index]
                if not inner:
                    head = between
                elif normalize(between):
                    out.append((head, ",".join(inner)))
                    head, inner = between, []
                start = index + 1
            depth += 1
        elif ch in ")]":
            depth -= 1
            if depth == 0:
                inner.append(item[start:index])
                start = index + 1
    tail = item[start:]
    if inner:
        out.append((head, ",".join(inner)))
        if normalize(tail):
            out.append((tail, ""))
    else:
        out.append((tail, ""))
    return out


def _is_bare(verb: re.Pattern, text: str) -> bool:
    """The text is the verb alone: "içerir", not "buğday unu içerir"."""
    word = f"x {normalize(text)}"
    match = verb.search(word)
    return match is not None and match.end() == len(word) and word.count(" ") == 1


def _attach_verb(groups, patterns: _Patterns):
    """"aroma (buğday) içerebilir", "buğday unu (gluten) içermez": the verb changes what the group before it means, so
    the two stay one unread item. The warning itself is recovered from it (_warnings_left_in_mentions)."""
    if len(groups) > 1:
        *rest, (head, inner), (verb, verb_inner) = groups
        if not verb_inner and (_is_bare(patterns.may_contain_verb, verb) or _is_bare(patterns.denial, verb)):
            return [*rest, (f"{head} ({inner}) {verb}", "")]
    return groups


def _mentions_from_list(text: str, kind: str, patterns: _Patterns, parent: str = ""):
    out = []

    def add(head, inner, declared=False):
        if not head.strip() and inner:          # "(E102)" alone
            head, inner = inner, ""
        mention = Mention(raw=head.strip(), norm=normalize(head), kind=kind, parent=parent, declared=declared)
        if inner:
            mention.children = _mentions_from_list(inner, kind, patterns, parent=mention.norm)
        if mention.norm:
            out.append(mention)

    for item in _split_top(text):
        head, colon, member = item.partition(":")
        if colon and member.strip() and not re.search(r"[(\[]", head):    # "emülgatör: lesitin" → class: member
            add(head, member)
            continue
        if is_instruction(normalize(item)):        # "Son tüketim tarihi (STT) ambalaj üzerinde": one note, not a list
            add(item, "")
            continue
        for index, (head, inner) in enumerate(_attach_verb(_bracket_groups(item), patterns)):
            if index:                              # "yağ (palm)* ve tuz": the conjunction joins items, it is not a name
                lowered = _MARKUP.sub(" ", _lower(head))
                conjunction = patterns.list_conjunction.match(" " + lowered)
                if conjunction and len(lowered) == len(head):
                    head = head[conjunction.end() - 1:]
                if out and not inner and _is_bare(patterns.contains, head):
                    out[-1].declared = True        # "süt (inek) içerir"
                    continue
            label, colon, member = head.partition(":")
            if colon and label.strip() and member.strip() and not re.search(r"[(\[]", label):   # "yağ (palm) emülgatör: lesitin (soya)"
                add(label, f"{member} ({inner})" if inner else member)
                continue
            c = None if inner else patterns.contains.fullmatch(normalize(head))
            if c:                                  # allergen statement "gluten içerir" → the substance itself
                head = _without_verb(head, c.group(1), patterns)
            add(head, inner, declared=bool(c))
    return out


def _without_verb(head: str, substance: str, patterns: _Patterns) -> str:
    """The declared substance; line breaks are kept, because one may stand for a lost comma ("Buğday unu⏎Gluten içerir")."""
    *lines, last = head.strip().split("\n")
    if not lines:
        return substance
    c = patterns.contains.fullmatch(normalize(last))
    return "\n".join([*lines, c.group(1)] if c else lines)


def _normalize_lines(text: str) -> str:
    """normalize(), but line breaks stay: one may stand for a lost comma or period."""
    return re.sub(r"\s*\0\s*", "\n", normalize(text.replace("\0", " ").replace("\n", "\0"))).strip()


def _split_may_contain(sentence: str, first_sentence: bool, patterns: _Patterns):
    main_parts, may = [], []
    # Mask percentages and markup without moving the offsets used to slice the raw sentence.
    searchable = _MARKUP.sub(" ", _lower(sentence))
    if len(searchable) != len(sentence):        # offsets would not line up: keep the whole sentence (unknown → risk up)
        return [sentence.rstrip(".")], []
    searchable = _PERCENT.sub(lambda match: " " * len(match[0]), searchable)
    position, consumed = 0, False
    while verb := patterns.may_contain_verb.search(searchable, position):
        if _depth(searchable[:verb.start()]):    # inside "(…)": the parentheses keep their sub-ingredients (risk up)
            position = verb.end()
            continue
        separators = list(_top_separators(searchable))
        before = searchable[:verb.start()]
        prefixes = [m for m in patterns.may_contain_prefix.finditer(before) if not _depth(before[:m.start()])]
        if prefixes:                             # "eser miktarda" outside parentheses: the warning starts there
            start, list_start = prefixes[-1].start(), prefixes[-1].end()
        else:
            # Inside the ingredient list (first sentence), or after an earlier warning in the same sentence, a
            # warning covers only its own clause: the part after the last top-level comma or semicolon.
            clause = first_sentence or consumed
            start = max((i + 1 for i in separators if i < verb.start()), default=0) if clause else 0
            list_start = start
        listed = _normalize_lines(sentence[list_start:verb.start()])
        if not listed:
            break
        main_parts.append(sentence[:start])
        listed = patterns.list_conjunction.sub(",", listed)
        warned = _mentions_from_list(_drop_stray_brackets(listed), "may_contain", patterns)
        for mention in warned:
            mention.unmarked = not prefixes
        may.extend(warned)
        tail = verb.end()                  # whatever follows the verb stays in the list: dropping it could hide a claim
        sentence, searchable, position, consumed = sentence[tail:], searchable[tail:], 0, True
    main_parts.append(sentence.rstrip("."))
    return main_parts, may


def _warnings_left_in_mentions(mentions, patterns: _Patterns):
    """Safety net (red line 3): a "X içerebilir" that the splitting left inside an ingredient mention (odd OCR
    parentheses, a warning nested in a sub-list) also yields X as a may-contain mention. It only adds mentions, so it
    can only raise an outcome; the ingredient mention itself stays (and stays unknown)."""
    out = []
    for mention in flatten(mentions):
        for verb in patterns.may_contain_verb.finditer(mention.norm):
            before = mention.norm[:verb.start()]
            if before.rstrip().endswith(")"):      # "aroma (buğday) içerebilir": the warning is about the whole group
                head, inner = _bracket_groups(_split_top(_drop_stray_brackets(before))[-1])[-1]
                before = f"{head} ({inner})"
            else:
                before = re.split(r"[,;.()\[\]]", before)[-1]
            if prefix := list(patterns.may_contain_prefix.finditer(before)):
                before = before[prefix[-1].end():]
            listed = patterns.list_conjunction.sub(",", normalize(before))
            out.extend(_mentions_from_list(_drop_stray_brackets(listed), "may_contain", patterns) if listed else [])
    return out


def _foreign_statement(sentence: str, patterns: _Patterns):
    """(text before it, mentions) of a foreign "may contain" or "contains" sentence, or None. A denial is left alone: it
    stays in the list as unread text, so it supports nothing."""
    searchable = _MARKUP.sub(" ", _lower(sentence)).rstrip(" .!")
    if len(_lower(sentence)) != len(sentence):
        return None
    for language in patterns.foreign:
        for kind, pattern in (("may_contain", language.may_contain), ("ingredient", language.contains)):
            found = pattern.search(searchable)
            if not found or _depth(searchable[:found.start()]) or language.denial.search(searchable):
                continue
            begin, end = next(span for span in found.regs[1:] if span != (-1, -1))
            mentions = []
            for item in _split_top(_drop_stray_brackets(language.conjunction.sub(",", _MARKUP.sub(" ", sentence)[begin:end]))):
                name = item[found_article.end():] if (found_article := language.article.match(_lower(item))) else item
                mentions += _mentions_from_list(language.forms.get(normalize(name), name), kind, patterns)
            if not mentions:                   # "May contain:" and the photo ends: it stays as text nobody could read
                continue
            for mention in mentions:
                mention.declared = kind == "ingredient"
            return sentence[:found.start()], mentions
    return None


def split_label(text: str):
    """Return (mentions, may_contain_mentions, full_normalised_text)."""
    patterns = load_patterns()
    main_parts, may, stated = [], [], []
    for index, sentence in enumerate(_sentences(text, patterns)):
        claim = _sentence_claim(sentence, patterns)
        # Keep negated claims as ingredients so the full-text rule check cannot clear the label.
        if claim:
            if claim.negated:
                main_parts.append(sentence.rstrip("."))
            continue
        if foreign := _foreign_statement(sentence, patterns):
            sentence, said = foreign
            (may if said and said[0].kind == "may_contain" else stated).extend(said)
        ingredients, may_mentions = _split_may_contain(sentence, index == 0, patterns)
        main_parts.extend(ingredients)
        may.extend(may_mentions)
    mentions = _mentions_from_list(_drop_stray_brackets(", ".join(main_parts)), "ingredient", patterns) + stated
    may.extend(_warnings_left_in_mentions(mentions, patterns))
    # The claim rule still reads this text (D8): a negated claim ("glutensiz değil") must not be found in it anywhere.
    full = normalize(_join_hyphenated(unicodedata.normalize("NFC", text), patterns))
    return mentions, may, re.sub(r"\s+", " ", patterns.negated_claim.sub(" ", full)).strip()


def flatten(mentions):
    for m in mentions:
        yield m
        yield from flatten(m.children)


# "E 220" with a space counts only at the start or end of an item: "vitamin e 100 mg" is an amount, not an additive.
_E_NUMBER_WORD = re.compile(r"(?<![\w-])(?:e-?\d{3,4}[a-z]?(?!\w)|e\s*-?\s*\d{3,4}[a-z]?\s*$)|^\s*e\s*-?\s*\d{3,4}[a-z]?(?!\w)")
_NUMBER_WORD = re.compile(r"(?:^|\s+)\d+(?:\s+|$)")


def partitions(raw: str):
    """Ways to read one item as several, best first: its lines, its conjunctions, its E-numbers, its loose numbers (what
    is left of a percentage). The text alone cannot tell which one is right; matching decides (pipeline.separate_joined)."""
    lowered = _lower(raw)
    spans = [[m.span() for m in re.finditer(r"\s*\n\s*", raw)]]
    if len(lowered) == len(raw):
        spans.append([m.span() for m in load_patterns().list_conjunction.finditer(lowered)])
        spans.append([(i, i) for m in _E_NUMBER_WORD.finditer(lowered) for i in m.span()])
        spans.append([m.span() for m in _NUMBER_WORD.finditer(lowered)])
    for cuts in spans:
        parts, start = [], 0
        for begin, end in [*cuts, (len(raw), len(raw))]:
            parts.append(raw[start:begin].strip())
            start = end
        parts = [part for part in parts if normalize(part)]
        if parts and cuts and parts != [raw.strip()]:
            yield parts
