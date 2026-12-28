"""Rule table → outcome per condition. The decision comes only from data/kurallar/*.csv (decision record K5)."""
import csv
from decimal import Decimal
from urllib.parse import urlsplit

from .. import codes, config
from ..matching import SEMANTIC_METHOD, UNRECOGNISED_METHODS

from ..text import flatten, fold
from ..types import Outcome, SEVERITY_BY_LABEL as SEVERITY

SALT_TO_SODIUM = 2.5  # Reg. (EU) 1169/2011 Annex I: salt = sodium × 2.5
UNKNOWN_REASON = "tanınmayan içerik"  # D3 reason prefix; the API reads it to fill unknown_mentions
PENDING_REASON = "sözlük bağı onay bekleyen içerik"  # read, but where it belongs is not reviewed yet
NOTHING_RECOGNISED_REASON = "tanınan içerik yok"  # D2 reason; also fills unknown_mentions
SCOPE_REASON = "bu durum için etkin kural yok (kapsam dışı)"
MAY_CONTAIN_FALLBACK_REASON = "bu durum için 'içerebilir' kuralı yok"


def load_rules(path=None, include_drafts=False):
    with open(path or config.rules_path(), encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    sources = config.sources_path()
    if sources.is_file():
        with sources.open(encoding="utf-8", newline="") as f:
            catalog = {source["kaynak_id"]: source for source in csv.DictReader(f)}
        for row in rows:
            if source := catalog.get(row.get("kaynak_id")):
                row["kaynak_baslik"] = source["baslik"]
                if url := _web_address(source.get("url")):
                    row["kaynak_url"] = url
    return rows if include_drafts else active_rules(rows)


_NOT_IN_URI = set('"<>\\^`{|}')   # RFC 3986: never allowed unescaped


def _web_address(value):
    """The catalog's url cell is free text; only one plain http(s) address becomes a link (openapi Source.url).

    Anything else (a note, two addresses, another scheme, credentials, a character a URI may not hold) is left out,
    and a malformed cell never stops the service from loading its rules."""
    value = (value or "").strip()
    if not value.isascii() or not value.isprintable() or any(ch.isspace() or ch in _NOT_IN_URI for ch in value):
        return None
    try:
        parts = urlsplit(value)
        parts.port   # raises on a port that is out of range or not a number
    except ValueError:
        return None
    if parts.scheme in ("http", "https") and parts.hostname and parts.username is None:
        return value
    return None


def _reviewed(row):
    """K6: two different reviewers, neither of them the row's author; status 'etkin' where the table has that column."""
    names = [(row.get(k) or "").strip().casefold() for k in ("kontrol_eden_1", "kontrol_eden_2")]
    author = (row.get("yazan") or "").strip().casefold()
    status = row.get("durum_satir")
    return all(names) and names[0] != names[1] and author not in names and (status is None or status.strip() == "etkin")


def _prerequisites(row):
    return {part.strip() for part in (row.get("bagimlilik") or "").split("|") if part.strip()}


def active_rules(rows):
    """Reviewed rows whose prerequisites are also active (D1). A default such as LAK-02 ("no milk declared") is
    meaningless while the check it depends on (LAK-01) is a draft, so it is dropped rather than read as "did not fire"."""
    active = [r for r in rows if _reviewed(r)]
    while True:
        ids = {r["kural_id"] for r in active}
        kept = [r for r in active if _prerequisites(r) <= ids]
        if len(kept) == len(active):
            return kept
        active = kept


def _hits(dictionary, matched, targets, exempt, *, offset=0):
    candidates = []
    exempt_descendants, similarity_hits = set(), set()
    concept_of = {id(mention): match.concept_id for mention, match in matched}
    for position, (mention, match) in enumerate(matched, start=offset):
        # An ambiguous alias counts only when every concept it may mean gives the same answer, so ambiguity never
        # lowers an outcome ("atta" → two wheat flours still hits gluten); otherwise it stays uncertainty (D3).
        concept_ids = [match.concept_id] if match.concept_id else list(getattr(match, "candidates", []))
        if not concept_ids:
            continue
        lineages = [{concept_id, *dictionary.ancestors(concept_id)} for concept_id in concept_ids]
        if match.method == SEMANTIC_METHOD:
            # Red lines 1 and 3: a similarity match (C5) may raise risk, never lower it. It counts for targets even
            # inside an exemption and never grants one; only a label that names the exempt product does (D9).
            if all(targets & lineage for lineage in lineages):
                candidates.append((position, mention))
                similarity_hits.add(id(mention))       # an exempt parent covers its named source, not C5's guess
        elif all(exempt & lineage for lineage in lineages) and not match.is_guess:
            # D9: only the source the exempt name itself says. "(arpa)" or a declaration "(buğday içerir)" is not that.
            exempt_ids = set().union(*lineages) & exempt
            exempt_descendants.update(id(child) for child in flatten(mention.children) if not child.declared
                                      and any(dictionary.names_source(e, concept_of.get(id(child), "")) for e in exempt_ids))
        elif all(targets & lineage and (match.is_guess or not exempt & lineage) for lineage in lineages):
            candidates.append((position, mention))
    return [(position, mention) for position, mention in candidates
            if id(mention) not in exempt_descendants or id(mention) in similarity_hits]


def _targets_and_exemptions(rule):
    targets = {part.strip() for part in rule["hedef"].split("|") if part.strip()}
    exempt = {part.strip() for part in rule["muaf"].split("|") if part.strip()}
    return targets, exempt


def _fallback_reason(outcome, reason, source="AGENTS.md kırmızı çizgi 3", *, positions=()):
    return {"kural_id": "-", "sonuc": outcome, "neden": reason, "kaynak": source, "dogrulama": "",
            "ifadeler": list(positions)}


def _band(value, spec, liquid):
    """spec: 'kati:0.5=X|5=Y|>=Z;sivi:...' or 'her_ikisi:...' → (outcome, limit, above).

    limit is the band's upper bound, or for the open last band ('>') the bound the value crossed; above tells them apart."""
    parts = dict(p.split(":", 1) for p in spec.split(";"))
    bands = parts.get("her_ikisi") or parts.get("sivi" if liquid else "kati")
    previous = None
    for step in bands.split("|") if bands else ():
        limit, outcome = step.split("=")
        if limit == ">":
            return outcome, previous, True
        if value <= float(limit):
            return outcome, float(limit), False
        previous = float(limit)
    return None, None, False


def _amount_tr(value):
    """Display only (D7): drop float noise and write the Turkish decimal comma; comparisons keep the raw value."""
    text = format(Decimal(f"{value:.10g}").normalize(), "f")   # 10 significant digits, never an exponent ("1e-05")
    return text.replace(".", ",")


def _evaluate_rule(row, dictionary, matched, may_matched, full_text, nutrition, liquid, derived):
    kind = row["kural_turu"]
    outcome = row["sonuc"]
    hit = None
    positions = []
    if kind in ("varlik", "icerebilir"):
        if kind == "varlik":
            mentions, prefix, offset = matched, "bulunan", 0
        else:
            mentions, prefix, offset = may_matched, "içerebilir", len(matched)
        found = _hits(dictionary, mentions, *_targets_and_exemptions(row), offset=offset)
        if found:
            hit = f"{prefix}: {', '.join(mention.raw for _, mention in found)}"
            positions = [position for position, _ in found]
    elif kind == "beyan":
        target = row["hedef"]
        if target.strip() and fold(target) in fold(full_text):
            hit = f"beyan: {target}"
    elif kind == "varsayilan":
        hit = "varsayılan"
    elif kind == "eksik_veri" and nutrition.get(row["hedef"]) is None:
        hit = "besin tablosu gerekli → kullanıcıdan istenir"

    if kind == "miktar":
        value = nutrition.get(row["hedef"])
        if value is None:
            return None
        outcome, limit, above = _band(value, row["bantlar"], liquid)
        if outcome is None:
            return None
        unit = "ml" if liquid else "g"
        detail = f"{codes.nutrient_label_tr(row['hedef'])} {_amount_tr(value)} g / 100 {unit}"
        if source := derived.get(row["hedef"]):
            field, entered = source
            detail = f"{codes.nutrient_label_tr(field)} {_amount_tr(entered)} g → {detail}"
        if limit is None:
            detail += " (sınırın üstünde)"   # an open band with no bound before it; not in any table today
        elif above:
            detail += f" ({_amount_tr(limit)} g sınırının üstünde)"
        else:
            detail += f" (≤ {_amount_tr(limit)} g)"
    elif hit:
        detail = f"{row['aciklama_tr']} ({hit})"
    else:
        return None

    return {"kural_id": row["kural_id"], "sonuc": outcome, "neden": detail,
            "kaynak": row.get("kaynak_baslik") or row["kaynak_id"], "dogrulama": row.get("not", ""),
            "ifadeler": positions}


def evaluate(dictionary, matched, may_matched, full_text, nutrition, liquid, conditions, rules):
    """matched / may_matched: [(Mention, Match)]; nutrition: {'sekerler_g_100': float|None, 'tuz_g_100': ...}."""
    nutrition = dict(nutrition)
    derived = {}   # field → (entered field, entered value): the reason shows what the user typed
    if nutrition.get("sodyum_g_100") is None and nutrition.get("tuz_g_100") is not None:
        nutrition["sodyum_g_100"] = nutrition["tuz_g_100"] / SALT_TO_SODIUM
        derived["sodyum_g_100"] = ("tuz_g_100", nutrition["tuz_g_100"])
    unknown = [(position, mention) for position, (mention, match) in enumerate(matched) if match.method in UNRECOGNISED_METHODS]
    unknown += [(position, mention) for position, (mention, match) in enumerate(may_matched, start=len(matched))
                if match.method in UNRECOGNISED_METHODS]   # D3: OCR can garble the very word the warning is about
    semantic = [(position, mention) for position, (mention, match) in enumerate(matched) if match.method == SEMANTIC_METHOD]
    guessed = [(position, mention) for position, (mention, match) in enumerate(matched) if match.is_guess]      # D11
    guessed += [(position, mention) for position, (mention, match) in enumerate(may_matched, start=len(matched)) if match.is_guess]
    pending = [(position, mention) for position, (mention, match) in enumerate([*matched, *may_matched])
               if match.concept_id and not match.is_guess and dictionary.link_pending(match.concept_id)]
    has_recognised_ingredient = any(x.concept_id and x.method != SEMANTIC_METHOD and not x.is_guess for _, x in matched)
    results = {}
    for cond in conditions:
        condition_rules = sorted((r for r in rules if r["durum"] == cond), key=lambda r: r["kural_id"])
        if not condition_rules:
            outcome = Outcome.UNVERIFIED.value
            reason = _fallback_reason(outcome, SCOPE_REASON, "FR-13")
            results[cond] = {"sonuc": outcome, "kurallar": [reason]}
            continue

        first_pass, dependent, defaults = [], [], []
        for row in condition_rules:
            if row["kural_turu"] == "varsayilan":
                defaults.append(row)
            elif prerequisites := _prerequisites(row):
                dependent.append((row, prerequisites))
            else:
                first_pass.append(row)

        def fired_reasons(rows):
            for row in rows:
                if reason := _evaluate_rule(row, dictionary, matched, may_matched, full_text, nutrition, liquid, derived):
                    yield reason

        fired = list(fired_reasons(first_pass))
        first_pass_ids = {reason["kural_id"] for reason in fired}
        fired.extend(fired_reasons(row for row, prerequisites in dependent if first_pass_ids.isdisjoint(prerequisites)))
        if not fired:
            fired.extend(fired_reasons(defaults))
        outcome = max((f["sonuc"] for f in fired), key=SEVERITY.get, default=Outcome.UNVERIFIED.value)
        presence_rules = [r for r in condition_rules if r["kural_turu"] == "varlik"]
        if SEVERITY[outcome] < Outcome.CAUTION.severity and not any(r["kural_turu"] == "icerebilir" for r in condition_rules):
            may_hits = []
            for r in presence_rules:
                may_hits.extend(_hits(dictionary, may_matched, *_targets_and_exemptions(r), offset=len(matched)))
            if may_hits:
                outcome = Outcome.CAUTION.value
                found = ", ".join(dict.fromkeys(mention.raw for _, mention in may_hits))
                positions = sorted({position for position, _ in may_hits})
                fired.append(_fallback_reason(outcome, f"içerebilir: {found} ({MAY_CONTAIN_FALLBACK_REASON})",
                                              positions=positions))
        # A similarity match (C5) may add a hit but never clears the label: the mention the dictionary could not
        # read stays uncertain, whatever C5 says it is (red lines 1 and 3; decision on #26).
        uncertain = sorted(unknown + semantic + guessed, key=lambda item: item[0])
        if outcome == Outcome.NO_ISSUE_FOUND.value and uncertain and presence_rules:
            outcome = Outcome.UNVERIFIED.value
            found = ", ".join(mention.raw for _, mention in uncertain)
            fired.append(_fallback_reason(outcome, f"{UNKNOWN_REASON}: {found}",
                                          positions=(position for position, _ in uncertain)))
        if outcome == Outcome.NO_ISSUE_FOUND.value and pending and presence_rules:
            outcome = Outcome.UNVERIFIED.value
            found = ", ".join(mention.raw for _, mention in pending)
            fired.append(_fallback_reason(outcome, f"{PENDING_REASON}: {found}", positions=(position for position, _ in pending)))
        if outcome == Outcome.NO_ISSUE_FOUND.value and not has_recognised_ingredient:
            outcome = Outcome.UNVERIFIED.value
            fired.append(_fallback_reason(outcome, NOTHING_RECOGNISED_REASON))
        results[cond] = {"sonuc": outcome, "kurallar": fired}
    return results
