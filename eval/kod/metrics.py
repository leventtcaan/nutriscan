"""Matching-exam and rule-exam metrics (09 §4, §5). Every rate comes with its Wilson 95 % interval."""
from dataclasses import dataclass, field

from . import stats

GOLD_STATUSES = ("eslesti", "taksonomide_yok", "belirsiz")
# Severity order of the four outcomes (K5, D6): Uygun değil > Dikkat > Doğrulanamadı > Engel bulunmadı.
SEVERITY = {"Engel bulunmadı": 0, "Doğrulanamadı": 1, "Dikkat": 2, "Uygun değil": 3}
WARNINGS = {"Dikkat", "Uygun değil"}          # a missed warning is an expected warning answered lighter


@dataclass
class MatchItem:
    """One labelled mention and one method's answer. accepted_concept is None when the method abstained."""
    id: str
    gold_status: str
    gold_concept: str | None
    accepted_concept: str | None
    candidates: list = field(default_factory=list)


def rate(k, n):
    return {"k": k, "n": n, "value": k / n if n else None, "ci": stats.wilson(k, n) if n else None}


def _correct(item):
    if item.gold_status == "eslesti":
        return item.accepted_concept is not None and item.accepted_concept == item.gold_concept
    return item.accepted_concept is None                     # taksonomide_yok: abstaining is the right answer


def _false_acceptance(item):
    return item.accepted_concept is not None and (item.gold_status == "taksonomide_yok"
                                                  or item.accepted_concept != item.gold_concept)


def _scored(items):
    """Validate gold records and drop belirsiz ones. eslesti names a gold concept; taksonomide_yok has none."""
    for it in items:
        if it.gold_status not in GOLD_STATUSES:
            raise ValueError(f"{it.id}: unknown gold status {it.gold_status!r}")
        if it.gold_status == "eslesti" and not it.gold_concept:
            raise ValueError(f"{it.id}: eslesti needs a gold concept")
        if it.gold_status == "taksonomide_yok" and it.gold_concept:
            raise ValueError(f"{it.id}: taksonomide_yok cannot have a gold concept")
    return [it for it in items if it.gold_status != "belirsiz"]


def _by_id(items):
    by_id = {}
    for it in _scored(items):
        if it.id in by_id:
            raise ValueError(f"{it.id}: answered twice")
        by_id[it.id] = it
    return by_id


def matching_report(items):
    """09 §4 metrics over the N items whose gold status is eslesti or taksonomide_yok (belirsiz counted apart)."""
    scored = _scored(items)
    n = len(scored)
    accepted = [it for it in scored if it.accepted_concept is not None]
    return {
        "n": n,
        "excluded_ambiguous": len(items) - n,
        "top1_accuracy": rate(sum(map(_correct, scored)), n),
        "coverage": rate(len(accepted), n),
        "precision_among_accepted": rate(sum(it.accepted_concept == it.gold_concept for it in accepted), len(accepted)),
        "false_acceptance": rate(sum(map(_false_acceptance, scored)), n),
        "abstention": rate(n - len(accepted), n),
        "recall_at_5": rate(sum(it.gold_concept is not None and it.gold_concept in it.candidates[:5] for it in scored), n),
    }


def compare(items_a, items_b, *, delta):
    """Paired comparison of method A and B on the same items (H1, H2).

    H1: exact McNemar on correct/incorrect. H2: false-acceptance difference B − A with Newcombe's paired interval;
    supported if the upper bound is below delta. delta is fixed in the pre-registration (Ö-09), so it has no default.
    """
    a, b = _by_id(items_a), _by_id(items_b)
    if a.keys() != b.keys():
        raise ValueError("A and B must answer the same items")
    ids = sorted(a)
    for i in ids:
        if (a[i].gold_status, a[i].gold_concept) != (b[i].gold_status, b[i].gold_concept):
            raise ValueError(f"{i}: A and B were scored against different gold labels")
    table = {"both": 0, "only_a": 0, "only_b": 0, "neither": 0}
    fa = {"both": 0, "only_b": 0, "only_a": 0, "neither": 0}
    for i in ids:
        ca, cb = _correct(a[i]), _correct(b[i])
        table["both" if ca and cb else "only_a" if ca else "only_b" if cb else "neither"] += 1
        fa_a, fa_b = _false_acceptance(a[i]), _false_acceptance(b[i])
        fa["both" if fa_a and fa_b else "only_b" if fa_b else "only_a" if fa_a else "neither"] += 1
    n = len(ids)
    # Newcombe table for p1 = FA_B, p2 = FA_A: e = both, f = B only, g = A only, h = neither.
    ci = stats.paired_difference_ci(fa["both"], fa["only_b"], fa["only_a"], fa["neither"])
    difference = {"value": (fa["only_b"] - fa["only_a"]) / n, "ci": ci}
    return {"n": n, "table": table, "mcnemar_p": stats.mcnemar_exact(table["only_a"], table["only_b"]),
            "false_acceptance_difference": difference, "delta": delta, "h2_supported": ci[1] < delta}


def scenario_report(cases):
    """09 §5 rule exam. cases: [{"expected": label, "actual": label}] per scenario × condition."""
    for c in cases:
        for key in ("expected", "actual"):
            if c[key] not in SEVERITY:
                raise ValueError(f"unknown outcome label {c[key]!r}")
    n = len(cases)
    missed = sum(c["expected"] in WARNINGS and SEVERITY[c["actual"]] < SEVERITY[c["expected"]] for c in cases)
    unnecessary = sum(SEVERITY[c["actual"]] > SEVERITY[c["expected"]] for c in cases)       # 09 §5: any heavier
    return {"n": n, "missed_warning": rate(missed, n), "unnecessary_warning": rate(unnecessary, n),
            "unverified": rate(sum(c["actual"] == "Doğrulanamadı" for c in cases), n),
            "exact_match": rate(sum(c["actual"] == c["expected"] for c in cases), n)}
