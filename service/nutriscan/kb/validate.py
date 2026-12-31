"""Check the raw knowledge-base tables against the data model."""
import csv
import math
import re
import tomllib
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from .. import codes, config
from .. import rules as rule_table
from ..matching.lexical import LINK, LINK_SELF, NO_LINK, is_reviewed
from ..text import PATTERN_KEYS, PATTERNS_FILE, compile_patterns, normalize
from ..types import SEVERITY_BY_LABEL, Outcome

_CONDITIONS = "kurallar/durumlar.csv"
_DERIVED_FIELDS = "kurallar/turetilen_alanlar.csv"
_SOURCES = "kaynaklar.csv"
_CONCEPTS = "sozluk/kavram.csv"
_ALIASES = "sozluk/esanlamli.csv"
_TEAM_ALIASES = "sozluk/ekip_esanlamli.csv"
_TEAM_NAMES = config.TEAM_NAMES_FILE
_TEAM_PARENTS = config.TEAM_PARENTS_FILE
_RULE_COLUMNS = """kural_id durum kural_turu hedef muaf bantlar bagimlilik sonuc aciklama_tr kaynak_id
    kaynak_bolum kaynak_turu surum durum_satir yazan kontrol_eden_1 kontrol_eden_2 kontrol_tarihi not""".split()
_TEAM_PARENT_COLUMNS = "kavram_id ust_id iliski gerekce durum onaylayan_1 onaylayan_2".split()
_TABLE_COLUMNS = {      # tables without which nothing else can be checked; the others are checked where they are read
    _CONDITIONS: "durum_id ad_tr kapsam_notu_tr gereken_besin",
    _DERIVED_FIELDS: "alan kaynak_alan bolen",
    _CONCEPTS: "kavram_id tur ad_tr ad_en ust_kavramlar kaynak",
    _ALIASES: "kavram_id metin dil kaynak",
    _TEAM_ALIASES: "kavram_id metin dil durum onaylayan_1 onaylayan_2",
}
_SOURCE_COLUMNS = "kaynak_id baslik url surum_tarihi lisans lisans_durumu alinan_alanlar tur kontrol_eden".split()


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


def _check_columns(header, required, path, report):
    missing = [column for column in required if column not in header]
    for column in missing:
        report._add("missing_column", path, None, f"Zorunlu sütun eksik: {column}.")
    return not missing


def _parts(value):
    return [part.strip() for part in value.split("|") if part.strip()]


def _number(value):
    try:
        number = float(value)
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def _check_sources(path, report):
    header, rows = _read_csv(path)
    if not _check_columns(header, _SOURCE_COLUMNS, _SOURCES, report):
        return None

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


def _check_team_names(data_dir, concepts, report):
    path = data_dir / _TEAM_NAMES
    if not path.is_file():
        return
    header, rows = _read_csv(path)
    if not _check_columns(header, "kavram_id ad_tr kaynak durum onaylayan_1 onaylayan_2".split(), _TEAM_NAMES, report):
        return
    seen = set()
    for row in rows:
        concept_id = row["kavram_id"]
        if concept_id not in concepts:
            report._add("team_name_unknown_concept", _TEAM_NAMES, concept_id, "Kavram bulunamadı.")
        if concept_id in seen or not row["ad_tr"].strip():
            report._add("team_name_invalid", _TEAM_NAMES, concept_id, "Ad boş olamaz ve bir kavramın tek adı olur.")
        seen.add(concept_id)
        if row["durum"].startswith("etkin") and not is_reviewed(row):
            report._add("team_name_unreviewed", _TEAM_NAMES, concept_id, "Etkin ad için iki farklı inceleyici gerekli.")


def _check_team_parents(data_dir, parents, rules, report):
    """Team links only add rule targets. Returns the inherited links as {concept: parents} for the cycle check."""
    path = data_dir / _TEAM_PARENTS
    links, own_links = defaultdict(set), defaultdict(set)
    if not path.is_file():
        return links
    header, rows = _read_csv(path)
    if not _check_columns(header, _TEAM_PARENT_COLUMNS, _TEAM_PARENTS, report):
        return links
    scopes = [(set(_parts(row.get("hedef") or "")), set(_parts(row.get("muaf") or ""))) for row in rules
              if row.get("kural_turu") in ("varlik", "icerebilir")]
    targets = set().union(*(hedef for hedef, _ in scopes))
    for row in rows:
        concept_id, parent, relation = row["kavram_id"], row["ust_id"], row["iliski"]
        for unknown in sorted({concept_id, parent} - parents.keys()):
            report._add("team_parent_unknown_concept", _TEAM_PARENTS, concept_id, f"Kavram bulunamadı: {unknown}.")
        if relation not in (LINK, LINK_SELF, NO_LINK):
            report._add("team_parent_bad_relation", _TEAM_PARENTS, concept_id, f"Geçersiz ilişki: {relation!r}.")
        if not row["gerekce"].strip():
            report._add("team_parent_reason_missing", _TEAM_PARENTS, concept_id, "Gerekçe boş olamaz.")
        if row["durum"].startswith("etkin"):
            first, second = (row[key].strip().casefold() for key in ("onaylayan_1", "onaylayan_2"))
            if not first or not second or first == second:
                report._add("team_parent_unreviewed", _TEAM_PARENTS, concept_id, "Etkin bağ için iki farklı inceleyici gerekli.")
        if relation in (LINK, LINK_SELF):
            (links if relation == LINK else own_links)[concept_id].add(parent)

    def reach(start):
        seen, pending = set(), list(start)
        while pending:
            node = pending.pop()
            if node not in seen:
                seen.add(node)
                pending.extend(set(parents.get(node, ())) | links.get(node, set()))
        return seen

    for concept_id in sorted(links.keys() | own_links.keys()):
        added = links.get(concept_id, set()) | own_links.get(concept_id, set())
        for parent in sorted(added):
            opened = set()
            without = {concept_id} | reach(set(parents.get(concept_id, ())) | (added - {parent}))
            for hedef, muaf in scopes:          # per rule: a concept may be one rule's target and another's exemption
                reached = reach([parent]) & muaf
                opened |= reached if without & hedef else reached - targets
            if opened:
                report._add("team_parent_opens_exemption", _TEAM_PARENTS, concept_id,
                            f"Bağ yalnız riski artırabilir; muaf kavrama ulaşıyor: {', '.join(sorted(opened))}.")
    return links


def _check_concepts(data_dir, rows, rules, rule_concepts, report):
    parents, imported = {}, {}
    duplicates = {}
    for row in rows:
        concept_id = row["kavram_id"]
        if concept_id in parents:
            duplicates[concept_id] = None
        imported[concept_id] = imported.get(concept_id, True) and (row.get("kaynak") or "").startswith("OFF")
        parents.setdefault(concept_id, set()).update(_parts(row["ust_kavramlar"]))
    for concept_id in duplicates:
        report._add("concept_duplicate", _CONCEPTS, concept_id, "Kavram kimliği birden çok satırda kullanılıyor.")
    for concept_id, links in parents.items():
        for parent in sorted(links - parents.keys()):
            serious = (concept_id in rule_concepts or not imported[concept_id]
                       or _as_e_number(parent) in rule_concepts)
            hint = f" ({_as_e_number(parent)} olarak var)" if _as_e_number(parent) in parents else ""
            report._add("concept_parent_missing", _CONCEPTS, concept_id, f"Üst kavram bulunamadı: {parent}{hint}.",
                        warning=not serious)
    team = _check_team_parents(data_dir, parents, rules, report)
    for cycle in _cycles({concept_id: sorted(links | team[concept_id]) for concept_id, links in parents.items()}):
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


def _check_bands(rule_id, spec, path, report):
    keys = set()
    for band in spec.split(";"):
        key, separator, steps = band.partition(":")
        if not separator or key not in ("kati", "sivi", "her_ikisi") or not steps or key in keys:
            report._add("band_syntax", path, rule_id, f"Geçersiz bant: {band!r}.")
            continue
        keys.add(key)
        previous_limit = None
        steps = steps.split("|")
        for index, step in enumerate(steps):
            limit, separator, outcome = step.partition("=")
            number = _number(limit) if limit != ">" else None
            last = index == len(steps) - 1
            if not separator or not outcome or "=" in outcome or (number is None and (limit != ">" or not last)):
                report._add("band_syntax", path, rule_id, f"{key!r} bandında geçersiz adım: {step!r}.")
                continue
            if outcome not in SEVERITY_BY_LABEL:
                report._add("bad_outcome", path, rule_id, f"{key!r} bandında geçersiz sonuç: {outcome!r}.")
            if number is not None:
                if previous_limit is not None and number <= previous_limit:
                    report._add("band_order", path, rule_id, f"{key!r} bandının sayısal sınırları artan sırada olmalı.")
                previous_limit = number
                if last:
                    report._add("band_last_step", path, rule_id, f"{key!r} bandının son adımı '>' olmalı.")
    if "her_ikisi" in keys and len(keys) > 1:
        report._add("band_syntax", path, rule_id, "'her_ikisi' bandı tek başına kullanılmalı.")
    if len(keys) == 1 and "her_ikisi" not in keys:
        report._add("band_missing", path, rule_id, "Bantlar hem katıyı hem sıvıyı kapsamalı; eksik olanda kural sessizce çalışmaz.")


def _check_review(row, path, report):
    rule_id = row["kural_id"]
    first, second, author = (row[key].strip().casefold() for key in ("kontrol_eden_1", "kontrol_eden_2", "yazan"))
    if not first or not second:
        report._add("reviewer_missing", path, rule_id, "Etkin kural için iki inceleyici gerekli.")
    elif first == second:
        report._add("reviewer_duplicate", path, rule_id, "İki inceleyici farklı kişiler olmalı.")
    if author and author in (first, second):
        report._add("reviewer_is_author", path, rule_id, "Kuralın yazarı inceleyici olamaz.")
    if not row["kontrol_tarihi"].strip():
        report._add("review_date_missing", path, rule_id, "Etkin kural için inceleme tarihi gerekli.")


def _check_rule_values(row, conditions, concepts, sources, path, report):
    rule_id, kind, target = row["kural_id"], row["kural_turu"], row["hedef"]
    if kind not in codes._RULE_TYPES:
        report._add("bad_rule_type", path, rule_id, f"Geçersiz kural türü: {kind!r}.")
    status = row["durum_satir"]
    if status not in ("taslak", "etkin", "emekli"):
        report._add("bad_status", path, rule_id, f"Geçersiz satır durumu: {status!r}.")
    if row["durum"] not in conditions:
        report._add("unknown_condition", path, rule_id, f"Sağlık durumu bulunamadı: {row['durum']!r}.")
    if row["kaynak_turu"] not in codes._SOURCE_KINDS:
        report._add("bad_source_kind", path, rule_id, f"Geçersiz kaynak türü: {row['kaynak_turu']!r}.")
    if sources is not None and row["kaynak_id"] not in sources:
        report._add("unknown_source", path, rule_id, f"Kaynak envanterde bulunamadı: {row['kaynak_id']!r}.")
    if kind in ("varlik", "icerebilir"):
        for concept_id in sorted(set(_parts(target) + _parts(row["muaf"])) - concepts):
            report._add("unknown_concept", path, rule_id, f"Hedef veya muaf kavram bulunamadı: {concept_id}.")
    if kind == "beyan" and not target.strip():
        report._add("claim_target_missing", path, rule_id, "Beyan kuralının hedefi boş olamaz.")
    if kind in ("miktar", "eksik_veri") and target not in codes._NUTRIENTS:
        report._add("bad_nutrient", path, rule_id, f"Geçersiz besin alanı: {target!r}.")
    if kind == "miktar":
        _check_bands(rule_id, row["bantlar"], path, report)
    elif row["sonuc"] not in SEVERITY_BY_LABEL:
        report._add("bad_outcome", path, rule_id, f"Geçersiz sonuç: {row['sonuc']!r}.")


def _check_rules(rows, conditions, concepts, sources, sources_missing, path, report):
    by_id = {}
    for row in rows:
        rule_id = row["kural_id"]
        if rule_id in by_id:
            report._add("duplicate_rule_id", path, rule_id, "Kural kimliği birden çok satırda kullanılıyor.")
        by_id.setdefault(rule_id, row)

    may_contain = {row["durum"] for row in rows if row["kural_turu"] == "icerebilir"}
    active = rule_table.active_rules(rows)
    active_ids = {row["kural_id"] for row in active}
    active_may_contain = {row["durum"] for row in active if row["kural_turu"] == "icerebilir"}
    for row in rows:
        rule_id, condition = row["kural_id"], row["durum"]
        _check_rule_values(row, conditions, concepts, sources, path, report)
        status = row["durum_satir"]
        if status == "etkin":
            _check_review(row, path, report)
            section = row["kaynak_bolum"].strip()
            if sources_missing or not section or "[..]" in section or not row["surum"].strip():
                report._add("source_unverified", path, rule_id,
                            "Etkin kural için kaynak envanteri, doğrulanmış bölüm ve sürüm gerekli.")
        for dependency in dict.fromkeys(_parts(row["bagimlilik"])):
            target = by_id.get(dependency)
            if target is None:
                report._add("dependency_unknown", path, rule_id, f"Bağımlı olunan kural bulunamadı: {dependency}.")
                continue
            if condition != target["durum"]:
                report._add("dependency_other_condition", path, rule_id, f"{dependency} başka bir sağlık durumuna ait.")
            if _parts(target["bagimlilik"]) or target["kural_turu"] == "varsayilan":
                report._add("dependency_not_first_pass", path, rule_id, f"{dependency} ilk geçişte değerlendirilmiyor.")
            if status == "etkin" and dependency not in active_ids:
                report._add("dependency_not_active", path, rule_id, f"{dependency} etkin değil; bu satır da çalışmaz.", warning=True)
        required_may_contain = active_may_contain if status == "etkin" else may_contain
        if (row["kural_turu"] == "varsayilan" and row["sonuc"] == Outcome.NO_ISSUE_FOUND.value
                and status in ("etkin", "taslak") and condition not in required_may_contain):
            report._add("default_without_may_contain", path, rule_id,
                        f"{condition!r} için 'Engel bulunmadı' varsayılanı bir 'icerebilir' kuralı gerektirir.",
                        warning=status == "taslak")


def _check_patterns(data_dir, report):
    """The language patterns are read on the first analysis; a missing or incomplete file must stop startup instead."""
    try:
        with open(data_dir / PATTERNS_FILE, "rb") as f:
            values = tomllib.load(f)
    except (OSError, tomllib.TOMLDecodeError) as error:
        report._add("patterns_unreadable", PATTERNS_FILE, None, f"Dil kalıpları okunamadı: {error}.")
        return
    missing = [key for key in PATTERN_KEYS if key not in values]
    for key in missing:
        report._add("patterns_missing_key", PATTERNS_FILE, key, f"Dil kalıplarında {key!r} anahtarı yok.")
    if not missing:
        try:
            compile_patterns(values)                    # the same code the service runs on the first analysis
        except (KeyError, TypeError, AttributeError, ValueError, re.error) as error:
            report._add("patterns_invalid", PATTERNS_FILE, None, f"Dil kalıpları geçersiz: {error!r}.")


def validate(data_dir: Path) -> Report:
    """Report problems without changing or filtering any CSV rows."""
    report = Report()
    complete = [_check_columns(_read_csv(data_dir / path)[0], columns.split(), path, report) for path, columns in _TABLE_COLUMNS.items()]
    if not all(complete):
        return report
    sources_path = data_dir / _SOURCES
    sources_missing = not sources_path.is_file()
    if sources_missing:
        report._add("sources_file_missing", _SOURCES, None, "Kaynak envanteri bulunamadı.", warning=True)
    sources = None if sources_missing else _check_sources(sources_path, report)

    rules_path = str(Path("kurallar") / config.rules_file_name())
    header, rules = _read_csv(data_dir / rules_path)
    rule_concepts = {concept for row in rules
                     for column in ("hedef", "muaf") for concept in _parts(row.get(column) or "")}
    _, rows = _read_csv(data_dir / _CONCEPTS)
    concepts = _check_concepts(data_dir, rows, rules, rule_concepts, report)
    _check_aliases(data_dir, concepts, report)
    _check_team_names(data_dir, concepts, report)
    _check_patterns(data_dir, report)
    _, rows = _read_csv(data_dir / _DERIVED_FIELDS)
    _check_derived_fields(rows, report)

    _, condition_rows = _read_csv(data_dir / _CONDITIONS)
    conditions = {row["durum_id"] for row in condition_rows}
    for row in condition_rows:
        for nutrient in _parts(row["gereken_besin"]):
            if nutrient not in codes._NUTRIENTS:
                report._add("bad_nutrient", _CONDITIONS, row["durum_id"], f"Geçersiz gereken besin alanı: {nutrient!r}.")

    if _check_columns(header, _RULE_COLUMNS, rules_path, report):
        _check_rules(rules, conditions, concepts, sources, sources_missing, rules_path, report)
        active = {row["durum"] for row in rules if row["durum_satir"] == "etkin"}
        for condition in sorted(conditions - active):
            report._add("condition_without_active_rule", _CONDITIONS, condition, "Sağlık durumu için etkin kural yok.",
                        warning=True)
    return report
