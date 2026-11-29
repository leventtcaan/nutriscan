"""Label text → mentions: normalise Turkish text, split the ingredient list, separate 'may contain' statements."""
import re
import tomllib
import unicodedata
from dataclasses import dataclass, field
from functools import cache

from . import config
from .config import PATTERNS_FILE

_TR_LOWER = str.maketrans({"I": "ı", "İ": "i"})
_TR_ASCII = str.maketrans("çğıöşü", "cgiosu")
_PERCENT = re.compile(r"%\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*%")
_E_CODE = re.compile(r"^e\s*-?\s*(\d{3,4})\s*([a-z])?(?:\s*\(?([ivx]+)\)?)?$")
_NEGATION_GAP = r"[\s,;:—–-]+"            # "glutensiz değil", "glutensiz — değildir"
_MARKUP = re.compile(r"[\"'“”‘’*•·_]")


def _lower(text: str) -> str:
    return text.translate(_TR_LOWER).lower()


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
    claims: dict[str, re.Pattern]
    negated_claim: re.Pattern
    may_contain_verb: re.Pattern
    may_contain_prefix: re.Pattern
    list_conjunction: re.Pattern
    contains: re.Pattern
    plural_suffix: re.Pattern
    plural_exceptions: frozenset[str]
    noise: re.Pattern


def _alternatives(phrases):
    escaped = [r"\s+".join(map(re.escape, phrase.split())) for phrase in phrases]
    return "(?:" + "|".join(escaped) + ")" if escaped else r"(?!)"


PATTERN_KEYS = ("headers", "claims", "claim_suffixes", "negations", "may_contain_verbs", "may_contain_prefix",
                "list_conjunctions", "contains_verbs", "plural_suffixes", "plural_exceptions", "noise_extra_letters",
                "instruction_markers")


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
        if key == "claims":
            if not isinstance(values[key], dict) or not values[key]:
                raise ValueError("claims: a table of claim codes is expected")
            for code, items in values[key].items():
                phrases(items, f"claims.{code}")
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
        claims=claims,
        negated_claim=re.compile(
            rf"\b{_alternatives(normalize(p) for phrases in values['claims'].values() for p in phrases)}"
            rf"(?: {suffixes})?{_NEGATION_GAP}{negations}\b"),
        may_contain_verb=re.compile(rf"(?<=\s){words('may_contain_verbs')}\b"),
        may_contain_prefix=re.compile(rf"\b{words('may_contain_prefix')}\b"),
        list_conjunction=re.compile(rf"\s+{words('list_conjunctions')}\s+"),
        contains=re.compile(rf"(.+?)\s+{words('contains_verbs')}"),
        plural_suffix=re.compile(rf"{words('plural_suffixes')}$"),
        plural_exceptions=frozenset(map(normalize, values["plural_exceptions"])),
        noise=re.compile(rf"[\d\s.,/()\[\]-]*[a-z{extra_letters}]?"),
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


@dataclass
class Claim:
    code: str
    text: str
    negated: bool


def _sentences(text: str, patterns: _Patterns):
    body = unicodedata.normalize("NFC", text).strip()
    sentences = _split_sentences(body)
    folded = _fold_header(body)
    header = patterns.header.search(folded, 0, len(sentences[0])) if len(folded) == len(body) else None
    # Only a title is dropped: the header must stand outside parentheses with no top-level "," or ";" before it
    # ("Süt, sos (içindekiler: su)" keeps everything; red line 3).
    if header and not _depth(folded[:header.start()]) and not any(_top_separators(folded[:header.start()])):
        sentences[0] = sentences[0][header.end():]
    return sentences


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
    """Yield commas and semicolons outside parentheses and brackets."""
    depth = 0
    for index, ch in enumerate(text):
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth = max(0, depth - 1)
        if ch in ",;" and depth == 0:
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


def _mentions_from_list(text: str, kind: str, patterns: _Patterns, parent: str = ""):
    out = []
    for item in _split_top(text):
        m = re.match(r"^(.*?)\s*[(\[](.*)[)\]]\s*$", item)
        head, inner = (m.group(1), m.group(2)) if m else (item, "")
        if not inner and ":" in head:              # "emülgatör: lesitin" → class: member
            head, inner = head.split(":", 1)
        c = patterns.contains.fullmatch(normalize(head))
        declared = bool(c and not inner)
        if declared:                               # allergen statement "gluten içerir" → the substance itself
            head = c.group(1)
        if not head.strip() and inner:          # "(E102)" alone
            head, inner = inner, ""
        mention = Mention(raw=head.strip(), norm=normalize(head), kind=kind, parent=parent, declared=declared)
        if inner:
            mention.children = _mentions_from_list(inner, kind, patterns, parent=mention.norm)
        if mention.norm:
            out.append(mention)
    return out


def _split_may_contain(sentence: str, first_sentence: bool, patterns: _Patterns, *, instruction: bool = False):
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
            if instruction and not clause:
                # Skip leading instruction clauses and keep the full comma-separated warning list.
                for separator in separators:
                    if separator >= verb.start() or not patterns.instruction.search(normalize(sentence[start:separator])):
                        break
                    start = separator + 1
            list_start = start
        listed = normalize(sentence[list_start:verb.start()])
        if not listed:
            break
        main_parts.append(sentence[:start])
        listed = patterns.list_conjunction.sub(",", listed)
        may.extend(_mentions_from_list(listed, "may_contain", patterns))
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
            before = re.split(r"[,;.()\[\]]", mention.norm[:verb.start()])[-1]
            if prefix := list(patterns.may_contain_prefix.finditer(before)):
                before = before[prefix[-1].end():]
            listed = patterns.list_conjunction.sub(",", normalize(before))
            out.extend(_mentions_from_list(listed, "may_contain", patterns) if listed else [])
    return out


def split_label(text: str):
    """Return (mentions, may_contain_mentions, full_normalised_text)."""
    patterns = load_patterns()
    main_parts, may = [], []
    for index, sentence in enumerate(_sentences(text, patterns)):
        claim = _sentence_claim(sentence, patterns)
        # Keep negated claims as ingredients so the full-text rule check cannot clear the label.
        if claim:
            if claim.negated:
                main_parts.append(sentence.rstrip("."))
            continue
        instruction = index != 0 and patterns.instruction.search(normalize(sentence)) is not None
        ingredients, may_mentions = _split_may_contain(sentence, index == 0, patterns, instruction=instruction)
        may.extend(may_mentions)
        if instruction:
            # Only the clauses that carry a marker are dropped: "Süt içerir; serin yerde saklayınız" keeps "Süt içerir"
            # (red line 3). Nested warnings in the dropped clauses still go through the warning safety net.
            clauses = _split_top(", ".join(ingredients))
            dropped = [c for c in clauses if patterns.instruction.search(normalize(c))]
            main_parts.extend(c for c in clauses if c not in dropped)
            may.extend(_warnings_left_in_mentions(_mentions_from_list(", ".join(dropped), "ingredient", patterns),
                                                  patterns))
        else:
            main_parts.extend(ingredients)
    mentions = _mentions_from_list(", ".join(main_parts), "ingredient", patterns)
    may.extend(_warnings_left_in_mentions(mentions, patterns))
    # The claim rule still reads this text (D8): a negated claim ("glutensiz değil") must not be found in it anywhere.
    return mentions, may, re.sub(r"\s+", " ", patterns.negated_claim.sub(" ", normalize(text))).strip()


def flatten(mentions):
    for m in mentions:
        yield m
        yield from flatten(m.children)
