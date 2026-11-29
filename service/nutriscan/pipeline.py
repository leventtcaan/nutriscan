"""One label through split (C3), match (C4 and optional C5), and evaluate (C6).

The API (#17) and the evaluation scripts call this same function, so what we measure is what we ship (NFR-8).
"""
from dataclasses import dataclass

from .matching import Dictionary, Match
from .matching.semantic import SemanticMatcher
from .rules import active_rules, evaluate, load_rules
from .text import Mention, flatten, load_patterns, split_label


@dataclass
class AnalysisResult:
    matched: list          # [(Mention, Match)] for ingredient mentions, sub-ingredients included
    may_matched: list      # [(Mention, Match)] for "may contain" mentions
    results: dict          # condition id → {"sonuc": ..., "kurallar": [...]}


def match_all(dictionary: Dictionary, mentions: list[Mention],
              semantic: SemanticMatcher | None = None) -> list[tuple[Mention, Match]]:
    out = []
    for m in flatten(mentions):
        x = dictionary.match(m.norm)
        if x.method == "unknown" and m.children and all(dictionary.match(c.norm).method == "e_code" for c in m.children):
            x = Match(method="function_label")      # "renklendirici (E102)": the head is a function name
        # A warning the splitter left inside an ingredient ("buğday içerebilir") is already a may-contain mention;
        # matching this copy would turn "may contain" into "contains".
        if x.method == "unknown" and semantic is not None and not load_patterns().may_contain_verb.search(m.norm):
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
    return AnalysisResult(matched, may_matched, results)
