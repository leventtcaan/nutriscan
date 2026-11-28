"""Check the raw knowledge-base tables against the data model."""
import csv
import math
import re
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from .. import codes
from ..text import normalize
from ..types import Outcome, SEVERITY_BY_LABEL

_RULES = "kurallar/kurallar.csv"
_CONDITIONS = "kurallar/durumlar.csv"
_DERIVED_FIELDS = "kurallar/turetilen_alanlar.csv"
_SOURCES = "kaynaklar.csv"
_CONCEPTS = "sozluk/kavram.csv"
_ALIASES = "sozluk/esanlamli.csv"
_TEAM_ALIASES = "sozluk/ekip_esanlamli.csv"
_RULE_COLUMNS = """kural_id durum kural_turu hedef muaf bantlar bagimlilik sonuc aciklama_tr kaynak_id
    kaynak_bolum kaynak_turu surum durum_satir yazan kontrol_eden_1 kontrol_eden_2 kontrol_tarihi not""".split()


@dataclass(frozen=True)
class Issue:
    code: str
    path: str
    row: str | None
    message: str


@dataclass
class Report:
    errors: list[Issue] = field(default_factory=list)
    warnings: list[Issue] = field(default_factory=list)

    def _add(self, code, path, row, message, *, warning=False):
        issues = self.warnings if warning else self.errors
        issues.append(Issue(code, path, row, message))


def _read_csv(path):
    with path.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f, restval="")
        return reader.fieldnames or [], list(reader)


def _parts(value):
    return [part.strip() for part in value.split("|") if part.strip()]


def _number(value):
    try:
        number = float(value)
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def _check_sources(data_dir, report):
    path = data_dir / _SOURCES
    if not path.is_file():
        report._add("sources_file_missing", _SOURCES, None, "Kaynak envanteri bulunamadı.", warning=True)
        return None

    _, rows = _read_csv(path)
    for row in rows:
        source_id = row["kaynak_id"]
        if row["lisans"].strip() in ("", "[..]"):
            report._add("license_missing", _SOURCES, source_id, "Lisans alanı doldurulmalı.")
        status = row["lisans_durumu"]
        if status not in ("dogrulandi", "arastirma_kullanimi"):
            report._add("bad_license_status", _SOURCES, source_id, f"Geçersiz lisans durumu: {status!r}.")
        elif status == "arastirma_kullanimi":
            report._add("license_research_only", _SOURCES, source_id, "Lisans yalnız araştırma kullanımına uygun.",
                        warning=True)
    return {row["kaynak_id"] for row in rows}


def _cycles(parents):
    visited = set()
    for root in parents:
        if root in visited:
            continue
        path = {root: 0}
        stack = [(root, iter(parents[root]))]
        while stack:
            concept_id, edges = stack[-1]
            parent = next(edges, None)
            if parent is None:
                visited.add(concept_id)
                del path[concept_id]
                stack.pop()
            elif parent in path:
                yield [node for node, _ in stack[path[parent]:]] + [parent]
            elif parent in parents and parent not in visited:
                path[parent] = len(stack)
                stack.append((parent, iter(parents[parent])))


_OFF_E_NUMBER = re.compile(r"en:e(\d{3,4})([a-z]?)(?:\(?[ivx]+\)?)?")


def _as_e_number(concept_id):
    """OFF ingredient taxonomy spells additives 'en:e450' or 'en:e322(i)'; the concept table uses 'E450', 'E322'."""
    m = _OFF_E_NUMBER.fullmatch(concept_id)
    return f"E{m.group(1)}{m.group(2).upper()}" if m else None


def _check_concepts(rows, rule_concepts, report):
    """A defect is an error if it can change a rule's evaluation (team-entered row, a concept a rule names, or a missing
    parent spelled as a rule's E-number target); elsewhere in the OFF import it is a warning, reported but not blocking."""
    parents, imported = {}, {}
    for row in rows:
        concept_id = row["kavram_id"]
        from_off = (row.get("kaynak") or "").startswith("OFF")
        if concept_id in parents:
            serious = concept_id in rule_concepts or not (from_off and imported[concept_id])
            report._add("concept_duplicate", _CONCEPTS, concept_id, "Kavram kimliği birden çok satırda kullanılıyor.",
                        warning=not serious)
        imported[concept_id] = imported.get(concept_id, True) and from_off
        parents.setdefault(concept_id, set()).update(_parts(row["ust_kavramlar"]))
    for concept_id, links in parents.items():
        for parent in sorted(links - parents.keys()):
            serious = (concept_id in rule_concepts or not imported[concept_id]
                       or _as_e_number(parent) in rule_concepts)
            hint = f" ({_as_e_number(parent)} olarak var)" if _as_e_number(parent) in parents else ""
            report._add("concept_parent_missing", _CONCEPTS, concept_id, f"Üst kavram bulunamadı: {parent}{hint}.",
                        warning=not serious)
    for cycle in _cycles({concept_id: sorted(links) for concept_id, links in parents.items()}):
        report._add("concept_cycle", _CONCEPTS, cycle[0], f"Üst kavram döngüsü: {' → '.join(cycle)}.")
    return parents.keys()


def _check_aliases(data_dir, concepts, report):
    aliases = defaultdict(dict)
    for path in (_ALIASES, _TEAM_ALIASES):
        _, rows = _read_csv(data_dir / path)
        for row in rows:
            concept_id, text = row["kavram_id"], row["metin"]
            aliases[normalize(text)].setdefault(concept_id, (path, text))
            if concept_id not in concepts:
                report._add("alias_unknown_concept", path, text, f"Takma adın kavramı bulunamadı: {concept_id}.",
                            warning=True)
            if path == _TEAM_ALIASES and row["durum"].startswith("etkin"):
                first, second = (row[key].strip().casefold() for key in ("onaylayan_1", "onaylayan_2"))
                if not first or not second or first == second:
                    report._add("alias_unreviewed", path, text, "Etkin takma ad için iki farklı inceleyici gerekli.")
    for matches in aliases.values():
        if len(matches) > 1:
            path, text = next(iter(matches.values()))
            report._add("alias_ambiguous", path, text, f"{text!r} birden çok kavrama gidiyor: {', '.join(sorted(matches))}.",
                        warning=True)


def _check_derived_fields(rows, report):
    for row in rows:
        target, source = row["alan"], row["kaynak_alan"]
        divisor = _number(row["bolen"])
        if target not in codes._NUTRIENTS or source not in codes._NUTRIENTS or divisor is None or divisor <= 0:
            report._add("bad_derived_field", _DERIVED_FIELDS, target,
                        f"Türetim geçerli besin alanları ve pozitif bir bölen gerektirir: {source!r}, {row['bolen']!r}.")


def _check_bands(rule_id, spec, report):
    keys = set()
    for band in spec.split(";"):
        key, separator, steps = band.partition(":")
        if not separator or key not in ("kati", "sivi", "her_ikisi") or not steps or key in keys:
            report._add("band_syntax", _RULES, rule_id, f"Geçersiz bant: {band!r}.")
            continue
        keys.add(key)
        previous_limit = None
        steps = steps.split("|")
        for index, step in enumerate(steps):
            limit, separator, outcome = step.partition("=")
            number = _number(limit) if limit != ">" else None
            last = index == len(steps) - 1
            if not separator or not outcome or "=" in outcome or (number is None and (limit != ">" or not last)):
                report._add("band_syntax", _RULES, rule_id, f"{key!r} bandında geçersiz adım: {step!r}.")
                continue
            if outcome not in SEVERITY_BY_LABEL:
                report._add("bad_outcome", _RULES, rule_id, f"{key!r} bandında geçersiz sonuç: {outcome!r}.")
            if number is not None:
                if previous_limit is not None and number <= previous_limit:
                    report._add("band_order", _RULES, rule_id, f"{key!r} bandının sayısal sınırları artan sırada olmalı.")
                previous_limit = number
                if last:
                    report._add("band_last_step", _RULES, rule_id, f"{key!r} bandının son adımı '>' olmalı.")
    if "her_ikisi" in keys and len(keys) > 1:
        report._add("band_syntax", _RULES, rule_id, "'her_ikisi' bandı tek başına kullanılmalı.")


def _check_review(row, report):
    rule_id = row["kural_id"]
    first, second, author = (row[key].strip().casefold() for key in ("kontrol_eden_1", "kontrol_eden_2", "yazan"))
    if not first or not second:
        report._add("reviewer_missing", _RULES, rule_id, "Etkin kural için iki inceleyici gerekli.")
    elif first == second:
        report._add("reviewer_duplicate", _RULES, rule_id, "İki inceleyici farklı kişiler olmalı.")
    if author and author in (first, second):
        report._add("reviewer_is_author", _RULES, rule_id, "Kuralın yazarı inceleyici olamaz.")
    if not row["kontrol_tarihi"].strip():
        report._add("review_date_missing", _RULES, rule_id, "Etkin kural için inceleme tarihi gerekli.")


def _check_rule_values(row, conditions, concepts, sources, report):
    rule_id, kind, target = row["kural_id"], row["kural_turu"], row["hedef"]
    if kind not in codes._RULE_TYPES:
        report._add("bad_rule_type", _RULES, rule_id, f"Geçersiz kural türü: {kind!r}.")
    status = row["durum_satir"]
    if status not in ("taslak", "etkin", "emekli"):
        report._add("bad_status", _RULES, rule_id, f"Geçersiz satır durumu: {status!r}.")
    if row["durum"] not in conditions:
        report._add("unknown_condition", _RULES, rule_id, f"Sağlık durumu bulunamadı: {row['durum']!r}.")
    if row["kaynak_turu"] not in codes._SOURCE_KINDS:
        report._add("bad_source_kind", _RULES, rule_id, f"Geçersiz kaynak türü: {row['kaynak_turu']!r}.")
    if sources is not None and row["kaynak_id"] not in sources:
        report._add("unknown_source", _RULES, rule_id, f"Kaynak envanterde bulunamadı: {row['kaynak_id']!r}.")
    if kind in ("varlik", "icerebilir"):
        for concept_id in sorted(set(_parts(target) + _parts(row["muaf"])) - concepts):
            report._add("unknown_concept", _RULES, rule_id, f"Hedef veya muaf kavram bulunamadı: {concept_id}.")
    if kind in ("miktar", "eksik_veri") and target not in codes._NUTRIENTS:
        report._add("bad_nutrient", _RULES, rule_id, f"Geçersiz besin alanı: {target!r}.")
    if kind == "miktar":
        _check_bands(rule_id, row["bantlar"], report)
    elif row["sonuc"] not in SEVERITY_BY_LABEL:
        report._add("bad_outcome", _RULES, rule_id, f"Geçersiz sonuç: {row['sonuc']!r}.")
    if status == "etkin":
        _check_review(row, report)


def _check_rules(rows, conditions, concepts, sources, report):
    by_id = {}
    for row in rows:
        rule_id = row["kural_id"]
        if rule_id in by_id:
            report._add("duplicate_rule_id", _RULES, rule_id, "Kural kimliği birden çok satırda kullanılıyor.")
        by_id.setdefault(rule_id, row)

    may_contain = {row["durum"] for row in rows if row["kural_turu"] == "icerebilir"}
    for row in rows:
        rule_id, condition = row["kural_id"], row["durum"]
        _check_rule_values(row, conditions, concepts, sources, report)
        for dependency in dict.fromkeys(_parts(row["bagimlilik"])):
            target = by_id.get(dependency)
            if target is None:
                report._add("dependency_unknown", _RULES, rule_id, f"Bağımlı olunan kural bulunamadı: {dependency}.")
                continue
            if condition != target["durum"]:
                report._add("dependency_other_condition", _RULES, rule_id, f"{dependency} başka bir sağlık durumuna ait.")
            if _parts(target["bagimlilik"]) or target["kural_turu"] == "varsayilan":
                report._add("dependency_not_first_pass", _RULES, rule_id, f"{dependency} ilk geçişte değerlendirilmiyor.")
        if row["kural_turu"] == "varsayilan" and row["sonuc"] == Outcome.NO_ISSUE_FOUND.value and condition not in may_contain:
            report._add("default_without_may_contain", _RULES, rule_id,
                        f"{condition!r} için 'Engel bulunmadı' varsayılanı bir 'icerebilir' kuralı gerektirir.",
                        warning=row["durum_satir"] != "etkin")


def validate(data_dir: Path) -> Report:
    """Report problems without changing or filtering any CSV rows."""
    report = Report()
    sources = _check_sources(data_dir, report)
    header, rules = _read_csv(data_dir / _RULES)
    rule_concepts = {concept for row in rules if row.get("kural_turu") in ("varlik", "icerebilir")
                     for column in ("hedef", "muaf") for concept in _parts(row.get(column) or "")}
    _, rows = _read_csv(data_dir / _CONCEPTS)
    concepts = _check_concepts(rows, rule_concepts, report)
    _check_aliases(data_dir, concepts, report)
    _, rows = _read_csv(data_dir / _DERIVED_FIELDS)
    _check_derived_fields(rows, report)

    _, condition_rows = _read_csv(data_dir / _CONDITIONS)
    conditions = {row["durum_id"] for row in condition_rows}
    for row in condition_rows:
        for nutrient in _parts(row["gereken_besin"]):
            if nutrient not in codes._NUTRIENTS:
                report._add("bad_nutrient", _CONDITIONS, row["durum_id"], f"Geçersiz gereken besin alanı: {nutrient!r}.")

    missing = [column for column in _RULE_COLUMNS if column not in header]
    for column in missing:
        report._add("missing_column", _RULES, None, f"Zorunlu sütun eksik: {column}.")
    if not missing:
        _check_rules(rules, conditions, concepts, sources, report)
        active = {row["durum"] for row in rules if row["durum_satir"] == "etkin"}
        for condition in sorted(conditions - active):
            report._add("condition_without_active_rule", _CONDITIONS, condition, "Sağlık durumu için etkin kural yok.",
                        warning=True)
    return report
