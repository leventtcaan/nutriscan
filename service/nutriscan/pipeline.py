"""One label through split (C3), match (C4 and optional C5), and evaluate (C6).

The API (#17) and the evaluation scripts call this same function, so what we measure is what we ship (NFR-8).
"""
import re
from dataclasses import dataclass, replace

from .matching import Dictionary, Match
from .matching.semantic import SemanticMatcher
from .rules import active_rules, evaluate, load_rules
from .text import Mention, flatten, load_patterns, split_label
from .types import SEVERITY_BY_LABEL as SEVERITY


CERTAIN_HEAD_METHODS = frozenset({"exact", "plural"})
E_NUMBER = re.compile(r"\be\s*-?\s*\d")             # same shape text.e_code reads


@dataclass
class AnalysisResult:
    matched: list          # [(Mention, Match)] for ingredient mentions, sub-ingredients included
    may_matched: list      # [(Mention, Match)] for "may contain" mentions
    results: dict          # condition id → {"sonuc": ..., "kurallar": [...]}


def _instruction_only(m: Mention, x: Match) -> bool:
    """A storage or date note ("serin yerde saklayınız") is not an ingredient. Dropped only when it is unread, has no
    sub-ingredient, carries an instruction marker and every word of it is in the closed instruction vocabulary of
    dil_kaliplari.toml. Any other word, a food the dictionary does not know included, keeps it as an unknown mention,
    which raises risk (red line 3)."""
    patterns = load_patterns()
    if x.method != "unknown" or m.children or not patterns.instruction.search(m.norm):
        return False
    if E_NUMBER.search(m.norm):
        return False                                       # "E250 tüketiniz": an additive joined to a note by OCR
    tokens = re.findall(r"[^\W_]+", patterns.instruction_phrase.sub(" ", m.norm))
    # Numbers ("2027") and single letters ("(p)", "°c") are notes' noise; a token mixing both ("b12") is not.
    return all(t in patterns.instruction_vocabulary or t.isdigit() or (len(t) == 1 and t.isalpha()) for t in tokens)


def match_all(dictionary: Dictionary, mentions: list[Mention],
              semantic: SemanticMatcher | None = None) -> list[tuple[Mention, Match]]:
    out = []
    for m in flatten(mentions):
        x = dictionary.match(m.norm)
        if m.children:
            children = [dictionary.match(c.norm) for c in m.children]
            # Only a bare qualifier names the source: an unread child or a declaration ("buğday içerir") does not.
            # Specialising can open an exemption, so only a head the dictionary read with certainty is specialised.
            if (x.method in CERTAIN_HEAD_METHODS and all(c.concept_id for c in children)
                    and not any(c.declared for c in m.children)):
                concept_id = dictionary.specialise(x.concept_id, [c.concept_id for c in children])
                if concept_id != x.concept_id:
                    x = replace(x, concept_id=concept_id)
            elif x.method == "unknown" and all(c.method == "e_code" for c in children):
                x = Match(method="function_label")      # "renklendirici (E102)": the head is a function name
        if _instruction_only(m, x):
            continue
        # A warning the splitter left inside an ingredient ("buğday içerebilir") is already a may-contain mention;
        # matching this copy would turn "may contain" into "contains".
        # A negated claim ("glutensiz değil") is kept as uncertain text on purpose; it is not an ingredient either.
        patterns = load_patterns()
        if (x.method == "unknown" and semantic is not None and not patterns.may_contain_verb.search(m.norm)
                and not patterns.negated_claim.search(m.norm)
                and not any(claim.fullmatch(m.norm) for claim in patterns.claims.values())):   # "su, glutensiz"
            x = semantic.match(m.norm)
        out.append((m, x))
    return out


def analyze(ingredients_text: str, nutrition: dict, liquid: bool, conditions: list[str],
            dictionary: Dictionary | None = None, rules: list | None = None,
            include_drafts: bool = False, semantic: SemanticMatcher | None = None) -> AnalysisResult:
    dictionary = dictionary or Dictionary()
    rules = load_rules(include_drafts=True) if rules is None else rules
    rules = rules if include_drafts else active_rules(rules)       # D1 holds for supplied rows too
    mentions, may, full = split_label(ingredients_text)
    matched = match_all(dictionary, mentions, semantic)
    may_matched = match_all(dictionary, may, semantic)
    results = evaluate(dictionary, matched, may_matched, full, nutrition, liquid, conditions, rules)
    if semantic is not None:
        # Method B may raise risk, never lower it (red lines 1 and 3): per condition, method A's result stands when
        # B's is milder (on a tie B's reasons are kept: they also name what C5 matched). This holds whatever the
        # rule table's defaults and dependencies are.
        lexical = evaluate(dictionary, match_all(dictionary, mentions), match_all(dictionary, may), full, nutrition,
                           liquid, conditions, rules)
        results = {cond: results[cond] if SEVERITY[results[cond]["sonuc"]] >= SEVERITY[lexical[cond]["sonuc"]]
                   else lexical[cond] for cond in results}
    return AnalysisResult(matched, may_matched, results)
