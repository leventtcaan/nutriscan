"""Rule table → outcome per condition. The decision comes only from data/kurallar/*.csv (decision record K5)."""
import csv
import re

from .. import config
from ..text import flatten
from ..types import Outcome, SEVERITY_BY_LABEL as SEVERITY

SALT_TO_SODIUM = 2.5  # Reg. (EU) 1169/2011 Annex I: salt = sodium × 2.5
UNKNOWN_REASON = "tanınmayan içerik"  # D3 reason prefix; the API reads it to fill unknown_mentions
NOTHING_RECOGNISED_REASON = "tanınan içerik yok"  # D2 reason; also fills unknown_mentions


def load_rules(path=None, include_drafts=False):
    with open(path or config.rules_path(), encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    return rows if include_drafts else active_rules(rows)


def _reviewed(row):
    """K6: two different reviewers, neither of them the row's author; status 'etkin' where the table has that column."""
    names = [(row.get(k) or "").strip().casefold() for k in ("kontrol_eden_1", "kontrol_eden_2")]
    author = (row.get("yazan") or "").strip().casefold()
    status = row.get("durum_satir")
    return all(names) and names[0] != names[1] and author not in names and (status is None or status.strip() == "etkin")


def _prerequisites(row):
    """'yalniz_CEL01_CEL02_tetiklenmediyse' → {'CEL01', 'CEL02'} (rule ids without the dash)."""
    parameter = row.get("parametre") or ""
    return set(re.findall(r"[A-Z]+\d+", parameter)) if parameter.startswith("yalniz_") else set()


def active_rules(rows):
    """Reviewed rows whose prerequisites are also active (D1). A default such as LAK-02 ("no milk declared") is
    meaningless while the check it depends on (LAK-01) is a draft, so it is dropped rather than read as "did not fire"."""
    active = [r for r in rows if _reviewed(r)]
    while True:
        ids = {r["kural_id"].replace("-", "") for r in active}
        kept = [r for r in active if _prerequisites(r) <= ids]
        if len(kept) == len(active):
            return kept
        active = kept


def _hits(dictionary, matched, targets, exempt):
    candidates = []
    exempt_descendants = set()
    for mention, match in matched:
        if not match.concept_id:
            continue
        lineage = {match.concept_id, *dictionary.ancestors(match.concept_id)}
        if exempt & lineage:
            exempt_descendants.update(id(child) for child in flatten(mention.children))
        elif targets & lineage:
            candidates.append(mention)
    return [mention.raw for mention in candidates if id(mention) not in exempt_descendants]


def _targets_and_exemptions(rule):
    targets = set(filter(None, rule["hedef"].split("|")))
    parameter = rule["parametre"]
    exempt = set(parameter[5:].split("|")) if parameter.startswith("muaf=") else set()
    return targets, exempt


def _fallback_reason(outcome, reason, source="AGENTS.md kırmızı çizgi 3"):
    return {"kural_id": "-", "sonuc": outcome, "neden": reason, "kaynak": source, "dogrulama": ""}


def _band(value, spec, liquid):
    """spec: 'kati:0.5=X|5=Y|>=Z;sivi:...' or 'her_ikisi:...' → outcome."""
    parts = dict(p.split(":", 1) for p in spec.split(";"))
    bands = parts.get("her_ikisi") or parts.get("sivi" if liquid else "kati")
    for step in bands.split("|"):
        limit, outcome = step.split("=")
        if limit == ">" or value <= float(limit):
            return outcome, (None if limit == ">" else float(limit))
    return None, None


def evaluate(dictionary, matched, may_matched, full_text, nutrition, liquid, conditions, rules):
    """matched / may_matched: [(Mention, Match)]; nutrition: {'sekerler_g_100': float|None, 'tuz_g_100': ...}."""
    nutrition = dict(nutrition)
    if nutrition.get("sodyum_g_100") is None and nutrition.get("tuz_g_100") is not None:
        nutrition["sodyum_g_100"] = nutrition["tuz_g_100"] / SALT_TO_SODIUM
    unknown = [m.raw for m, x in matched if x.method == "unknown"]
    has_recognised_ingredient = any(x.concept_id for _, x in matched)
    results = {}
    for cond in conditions:
        condition_rules = [r for r in rules if r["durum"] == cond]
        if not condition_rules:
            outcome = Outcome.UNVERIFIED.value
            reason = _fallback_reason(outcome, "bu durum için etkin kural yok (kapsam dışı)", "FR-13")
            results[cond] = {"sonuc": outcome, "kurallar": [reason]}
            continue

        fired = []
        for r in condition_rules:
            only_if = r["parametre"].startswith("yalniz_")
            if only_if and any(f["kural_id"].replace("-", "") in r["parametre"] for f in fired):
                continue
            kind = r["kural_turu"]
            hit = None
            if kind == "varlik":
                found = _hits(dictionary, matched, *_targets_and_exemptions(r))
                hit = found and f"bulunan: {', '.join(found)}"
            elif kind == "icerebilir":
                found = _hits(dictionary, may_matched, *_targets_and_exemptions(r))
                hit = found and f"içerebilir: {', '.join(found)}"
            elif kind == "beyan":
                hit = r["hedef"] in full_text and f"beyan: {r['hedef']}"
            elif kind == "varsayilan":
                hit = "varsayılan"
            elif kind == "miktar":
                value = nutrition.get(r["hedef"])
                if value is not None:
                    outcome, limit = _band(value, r["parametre"], liquid)
                    unit = "ml" if liquid else "g"
                    detail = f"{r['hedef'].split('_')[0]} {value:.10g} g / 100 {unit}"  # display drops float noise only; compared raw (D7)
                    fired.append({"kural_id": r["kural_id"], "sonuc": outcome,
                                  "neden": detail + (f" (≤ {limit})" if limit else " (sınırın üstünde)"),
                                  "kaynak": r["kaynak"], "dogrulama": r["dogrulama"]})
                continue
            elif kind == "eksik_veri":
                if nutrition.get(r["hedef"]) is None:
                    fired.append({"kural_id": r["kural_id"], "sonuc": r["sonuc"],
                                  "neden": "besin tablosu gerekli → kullanıcıdan istenir", "kaynak": r["kaynak"],
                                  "dogrulama": r["dogrulama"]})
                continue
            if hit:
                fired.append({"kural_id": r["kural_id"], "sonuc": r["sonuc"], "neden": f"{r['aciklama']} ({hit})",
                              "kaynak": r["kaynak"], "dogrulama": r["dogrulama"]})
        outcome = max((f["sonuc"] for f in fired), key=SEVERITY.get, default=Outcome.UNVERIFIED.value)
        presence_rules = [r for r in condition_rules if r["kural_turu"] == "varlik"]
        if SEVERITY[outcome] < Outcome.CAUTION.severity and not any(r["kural_turu"] == "icerebilir" for r in condition_rules):
            may_hits = []
            for r in presence_rules:
                may_hits.extend(_hits(dictionary, may_matched, *_targets_and_exemptions(r)))
            if may_hits:
                outcome = Outcome.CAUTION.value
                found = ", ".join(dict.fromkeys(may_hits))
                fired.append(_fallback_reason(outcome, f"içerebilir: {found} (bu durum için 'içerebilir' kuralı yok)"))
        if outcome == Outcome.NO_ISSUE_FOUND.value and unknown and presence_rules:
            outcome = Outcome.UNVERIFIED.value
            fired.append(_fallback_reason(outcome, f"{UNKNOWN_REASON}: {', '.join(unknown)}"))
        if outcome == Outcome.NO_ISSUE_FOUND.value and not has_recognised_ingredient:
            outcome = Outcome.UNVERIFIED.value
            fired.append(_fallback_reason(outcome, NOTHING_RECOGNISED_REASON))
        results[cond] = {"sonuc": outcome, "kurallar": fired}
    return results
