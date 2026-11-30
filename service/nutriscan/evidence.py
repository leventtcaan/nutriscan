"""Research-only references for matched ingredient concepts (K5).

Evidence is loaded from the versioned data catalog and kept outside the rule engine. The API may
show a condition-specific reference only when that condition was requested; concept-level additive
assessments are explicitly marked as general and never imply a disease-specific conclusion.
"""
import csv
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit


FIELDS = ("evidence_id", "concept_id", "source", "scope", "condition_id", "relation", "url", "source_version")
SOURCES = frozenset({"CTD", "JECFA"})
SCOPES = frozenset({"condition_specific", "additive_general"})


@dataclass(frozen=True, slots=True)
class Evidence:
    evidence_id: str
    concept_id: str
    source: str
    scope: str
    condition_id: str | None
    relation: str
    url: str
    source_version: str

    def as_api(self) -> dict:
        return {
            "evidence_id": self.evidence_id,
            "concept_id": self.concept_id,
            "source": self.source,
            "scope": self.scope,
            "condition_id": self.condition_id,
            "relation": self.relation,
            "url": self.url,
            "source_version": self.source_version,
        }


def _record(row: dict, line: int, concept_ids: set[str], condition_ids: set[str]) -> Evidence:
    if set(row) != set(FIELDS):
        raise ValueError(f"evidence CSV row {line}: expected columns {','.join(FIELDS)}")
    values = {key: (row[key] or "").strip() for key in FIELDS}
    if any(not values[field] for field in ("evidence_id", "concept_id", "source", "scope", "relation", "url", "source_version")):
        raise ValueError(f"evidence CSV row {line}: required value is blank")
    if values["concept_id"] not in concept_ids:
        raise ValueError(f"evidence CSV row {line}: unknown concept_id")
    if values["source"] not in SOURCES:
        raise ValueError(f"evidence CSV row {line}: unsupported source")
    if values["scope"] not in SCOPES:
        raise ValueError(f"evidence CSV row {line}: unsupported scope")
    condition_id = values["condition_id"] or None
    if values["scope"] == "condition_specific":
        if condition_id not in condition_ids:
            raise ValueError(f"evidence CSV row {line}: condition-specific evidence needs a supported condition_id")
    elif condition_id is not None:
        raise ValueError(f"evidence CSV row {line}: additive-general evidence cannot name a condition_id")
    parsed = urlsplit(values["url"])
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError(f"evidence CSV row {line}: url must be absolute HTTPS")
    return Evidence(
        evidence_id=values["evidence_id"], concept_id=values["concept_id"], source=values["source"], scope=values["scope"],
        condition_id=condition_id, relation=values["relation"], url=values["url"],
        source_version=values["source_version"],
    )


def catalog(rows, concept_ids: set[str], condition_ids: set[str]) -> dict[str, tuple[Evidence, ...]]:
    """Validate supplied records and index them deterministically by concept id."""
    grouped = {}
    seen_ids, seen_records = set(), set()
    for line, row in enumerate(rows, 2):
        evidence = _record(dict(row), line, concept_ids, condition_ids)
        identity = (evidence.concept_id, evidence.source, evidence.scope, evidence.condition_id,
                    evidence.relation, evidence.url)
        if evidence.evidence_id in seen_ids or identity in seen_records:
            raise ValueError(f"evidence CSV row {line}: duplicate evidence record")
        seen_ids.add(evidence.evidence_id)
        seen_records.add(identity)
        grouped.setdefault(evidence.concept_id, []).append(evidence)
    return {
        concept_id: tuple(sorted(records, key=lambda e: (e.source, e.scope, e.condition_id or "", e.relation, e.url)))
        for concept_id, records in grouped.items()
    }


def load(path: str | Path, concept_ids: set[str], condition_ids: set[str]) -> dict[str, tuple[Evidence, ...]]:
    """Read the evidence source-of-truth CSV, rejecting schema and referential errors at startup."""
    with open(path, encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        if tuple(reader.fieldnames or ()) != FIELDS:
            raise ValueError(f"evidence CSV header must be {','.join(FIELDS)}")
        return catalog(reader, concept_ids, condition_ids)


def for_conditions(records: tuple[Evidence, ...], conditions: set[str]) -> list[dict]:
    """Keep general records and condition-specific records for the requested conditions only."""
    return [record.as_api() for record in records
            if record.scope == "additive_general" or record.condition_id in conditions]
