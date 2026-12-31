"""One label through split (C3), match (C4 and optional C5), and evaluate (C6).

The API (#17) and the evaluation scripts call this same function, so what we measure is what we ship (NFR-8).
"""
from dataclasses import dataclass, replace

from . import config
from .matching import Dictionary, Match
from .matching.semantic import SemanticMatcher
from .rules import active_rules, evaluate, load_rules
from .text import Mention, flatten, fold, is_instruction, load_patterns, normalize, partitions, split_label, title_of
from .types import SEVERITY_BY_LABEL as SEVERITY


CERTAIN_HEAD_METHODS = frozenset({"exact", "plural"})
CERTAIN_PART_METHODS = CERTAIN_HEAD_METHODS | {"e_code"}


def _read_whole(x: Match) -> bool:
    """The dictionary knows this spelling, Turkish letters aside ("bugday unu"): enough to split a joined item there."""
    return x.method in CERTAIN_PART_METHODS or (x.method == "fuzzy" and x.score == 1.0)


@dataclass
class AnalysisResult:
    matched: list          # [(Mention, Match)] for ingredient mentions, sub-ingredients included
    may_matched: list      # [(Mention, Match)] for "may contain" mentions
    results: dict          # condition id → {"sonuc": ..., "kurallar": [...]}
    full_text: str = ""    # the whole label, normalised: what the claim rules read


def _instruction_only(m: Mention, x: Match) -> bool:
    """A storage or date note, or a heading ("Alerjen uyarısı: süt içerir"), is not an ingredient. Dropped only when it is
    unread; what stands under it may be an allergen statement alone, and that is read on its own."""
    return x.method == "unknown" and all(child.declared for child in m.children) and is_instruction(m.norm)


def _not_an_ingredient(norm: str) -> bool:
    """A warning, a denial ("süt tozu içermez") or a claim the splitter left inside an ingredient. A warning is already a may-contain mention, and
    matching this copy would turn "may contain" into "contains"; a negated claim ("glutensiz değil") is kept as
    uncertain text on purpose."""
    patterns = load_patterns()
    return bool(patterns.may_contain_verb.search(norm) or patterns.denial.search(norm) or patterns.negated_claim.search(norm)
                or any(claim.fullmatch(norm) for claim in patterns.claims.values()))        # "su, glutensiz"


def _joined_parts(dictionary: Dictionary, raw: str) -> list[str]:
    """[raw], or the ingredients it joins ("inek sütü ve yoğurt kültürü", a comma lost at a line end, "süt tozu E951").

    The whole is read first, so "mono ve digliseritler" stays one item. An unread item is split when the dictionary knows
    at least one part; the other parts stay in the list as unread text (red line 3). A fuzzy reading of the whole gives
    way only when every part is known for certain."""
    whole = dictionary.match(normalize(raw))
    if whole.method not in ("unknown", "fuzzy") or _read_whole(whole):
        return [raw]
    for parts in partitions(raw):
        read = [_read_whole(dictionary.match(normalize(part))) for part in parts]
        if all(read) or (whole.method == "unknown" and any(read)):
            return [piece for part, known in zip(parts, read) for piece in ([part] if known else _joined_parts(dictionary, part))]
    return [raw]


def separate_joined(dictionary: Dictionary, mentions: list[Mention]) -> list[Mention]:
    """Replace each mention that joins several ingredients by one mention per ingredient; the last keeps the children."""
    out = []
    for m in mentions:
        m.children = separate_joined(dictionary, m.children)
        parts = [m.raw]
        if next(partitions(m.raw), None) and not _not_an_ingredient(m.norm):
            x = dictionary.match(m.norm)
            if not _instruction_only(m, x):
                parts = _joined_parts(dictionary, m.raw)
        if len(parts) > 1:
            pieces = [Mention(raw=part, norm=normalize(part), kind=m.kind, parent=m.parent, declared=m.declared)
                      for part in parts]
            pieces[-1].children = m.children
            for child in m.children:
                child.parent = pieces[-1].norm
            out.extend(pieces)
        else:
            out.append(m)
    return out


def _lines_before_warning(dictionary: Dictionary, may: list[Mention]) -> list[Mention]:
    """"Buğday unu⏎Süt içerebilir": the period was lost, and the warning took the line before it. A line the dictionary
    reads goes back to the ingredients (red line 3); a name wrapped over two lines ("yer⏎fıstığı") is read whole first."""
    found = []
    for m in may:
        *earlier, last = m.raw.split("\n")
        if not m.unmarked or not earlier or m.children or dictionary.match(m.norm).method != "unknown":
            continue
        kept = []
        for line in earlier:
            if _read_whole(dictionary.match(normalize(line))):
                found.append(Mention(raw=line, norm=normalize(line)))
            else:
                kept.append(line)
        m.raw = "\n".join([*kept, last])
        m.norm = normalize(m.raw)
    return found


def _named_source(dictionary: Dictionary, norm: str) -> Match | None:
    """"Arpa şehriye" is not in the dictionary, but it says barley. A guess about the whole expression, so the engine lets
    it raise a result and never lets it support a positive one. Read last: earlier it would keep a joined item whole."""
    patterns = load_patterns()
    if _not_an_ingredient(norm) or patterns.named_source_blocker.search(norm):
        return None
    said = patterns.named_source.search(norm)
    concept_id = said and patterns.named_sources[" ".join(fold(said[0]).split())]
    if concept_id not in dictionary.concepts:
        return None
    return Match(concept_id, "fuzzy", round(len(said[0]) / (len(norm) + 1), config.MATCH_SCORE_DECIMALS), said[0])


def _source_in_title(dictionary: Dictionary, title: str) -> list[tuple[Mention, Match]]:
    """"Buğday unu İçindekiler: …": a name is no ingredient, so it decides nothing. But a label whose own name says wheat
    must not come out clear: the line joins as something nobody settled. "Ekmek" or "Glutensiz un" names no source."""
    if _not_an_ingredient(normalize(title)):
        return []
    lines = [Mention(raw=line.strip(), norm=normalize(line)) for line in title.split("\n") if normalize(line)]
    return [(line, Match(method="abstain")) for line in lines if _named_source(dictionary, line.norm)]


def match_all(dictionary: Dictionary, mentions: list[Mention],
              semantic: SemanticMatcher | None = None) -> list[tuple[Mention, Match]]:
    out = []
    for m in flatten(separate_joined(dictionary, mentions)):
        x = dictionary.match(m.norm)
        if m.children:
            children = [dictionary.match(c.norm) for c in m.children]
            # Only a bare qualifier names the source: an unread child or a declaration ("buğday içerir") does not.
            # Specialising can open an exemption, so head and source must both have been read with certainty.
            if (x.method in CERTAIN_HEAD_METHODS and all(c.concept_id and c.method in CERTAIN_HEAD_METHODS for c in children)
                    and not any(c.declared for c in m.children)):
                concept_id = dictionary.specialise(x.concept_id, [c.concept_id for c in children])
                if concept_id != x.concept_id:
                    x = replace(x, concept_id=concept_id)
            elif x.method == "unknown" and all(c.method == "e_code" for c in children):
                x = Match(method="function_label")      # "renklendirici (E102)": the head is a function name
        if _instruction_only(m, x):
            continue
        if x.method == "unknown" and semantic is not None and not _not_an_ingredient(m.norm):
            x = semantic.match(m.norm)
        if x.method in ("unknown", "abstain", "function_label"):
            x = _named_source(dictionary, m.norm) or x
        out.append((m, x))
    return out


def analyze(ingredients_text: str, nutrition: dict, liquid: bool, conditions: list[str],
            dictionary: Dictionary | None = None, rules: list | None = None,
            include_drafts: bool = False, semantic: SemanticMatcher | None = None) -> AnalysisResult:
    dictionary = dictionary or Dictionary()
    rules = load_rules(include_drafts=True) if rules is None else rules
    rules = rules if include_drafts else active_rules(rules)       # D1 holds for supplied rows too
    mentions, may, full = split_label(ingredients_text)
    dictionary = dictionary.for_label([m.norm for m in flatten([*mentions, *may])])
    mentions += _lines_before_warning(dictionary, may)
    titled = _source_in_title(dictionary, title_of(ingredients_text))
    matched = match_all(dictionary, mentions, semantic) + titled
    may_matched = match_all(dictionary, may, semantic)
    results = evaluate(dictionary, matched, may_matched, full, nutrition, liquid, conditions, rules)
    if semantic is not None:
        # Method B may raise risk, never lower it (red lines 1 and 3): per condition, method A's result stands when
        # B's is milder (on a tie B's reasons are kept: they also name what C5 matched). This holds whatever the
        # rule table's defaults and dependencies are.
        lexical = evaluate(dictionary, match_all(dictionary, mentions) + titled, match_all(dictionary, may), full, nutrition,
                           liquid, conditions, rules)
        results = {cond: results[cond] if SEVERITY[results[cond]["sonuc"]] >= SEVERITY[lexical[cond]["sonuc"]]
                   else lexical[cond] for cond in results}
    return AnalysisResult(matched, may_matched, results, full)
