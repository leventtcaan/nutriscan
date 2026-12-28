"""What would settle a "Doğrulanamadı"? The engine is asked again with one thing changed, so the answer follows the rule
table by itself. A question never changes the result: a word on the label does, a guess or a promise does not (red line 3)."""
from dataclasses import replace

from ..matching import SEMANTIC_METHOD, UNRECOGNISED_METHODS, Match
from ..types import SEVERITY_BY_LABEL as SEVERITY, Outcome
from .engine import evaluate


def _uncertain(match):
    return match.method in UNRECOGNISED_METHODS or match.method == SEMANTIC_METHOD or match.is_guess


def open_questions(dictionary, analysis, condition, rules):
    """[{"kind": "unread", "positions": [...], "outcome": ...} | {"kind": "claim", "text": ..., "outcome": ..., "also_unread": ...}]

    unread: words that were not read for certain; `outcome` is the worst they could make it.
    claim:  a statement the rule table knows; `outcome` is what the label would give with it, `also_unread` says that
            the unread words would have to be read as well."""
    unverified = Outcome.UNVERIFIED.value
    if analysis.results[condition]["sonuc"] != unverified:
        return []
    own = [row for row in rules if row["durum"] == condition]
    sources = [row for row in own if row["kural_turu"] == "varlik"]
    if not sources:
        return []

    def outcome(matched=analysis.matched, may=analysis.may_matched, text=analysis.full_text):
        return evaluate(dictionary, matched, may, text, {}, False, [condition], own)[condition]["sonuc"]

    def if_it_were_the_source(pairs, index):
        worst = max(sources, key=lambda row: SEVERITY[row["sonuc"]])
        mention, _ = pairs[index]
        source = Match(concept_id=worst["hedef"].split("|")[0].strip(), method="exact", score=1.0)
        return [*pairs[:index], (replace(mention, children=[]), source), *pairs[index + 1:]]

    out = []
    offset = len(analysis.matched)
    unread = [i for i, (_, match) in enumerate(analysis.matched) if _uncertain(match)]
    unread_may = [i for i, (_, match) in enumerate(analysis.may_matched) if _uncertain(match)]
    could_be = []
    if unread:
        could_be.append(outcome(matched=if_it_were_the_source(analysis.matched, unread[0])))
    if unread_may:
        could_be.append(outcome(may=if_it_were_the_source(analysis.may_matched, unread_may[0])))
    if could_be and SEVERITY[worst := max(could_be, key=SEVERITY.get)] > SEVERITY[unverified]:
        out.append({"kind": "unread", "positions": unread + [offset + i for i in unread_may], "outcome": worst})

    read = {"matched": [pair for pair in analysis.matched if not _uncertain(pair[1])],
            "may": [pair for pair in analysis.may_matched if not _uncertain(pair[1])]}
    if outcome(**read) != unverified:
        return out                              # reading the words is enough; the claim is already there
    for claim in dict.fromkeys(row["hedef"].strip() for row in own if row["kural_turu"] == "beyan"):
        text = f"{analysis.full_text} {claim}"
        for also_unread, words in ((False, {}), (True, read)):
            if SEVERITY[found := outcome(text=text, **words)] < SEVERITY[unverified]:
                out.append({"kind": "claim", "text": claim, "outcome": found, "also_unread": also_unread})
                break
    return out
