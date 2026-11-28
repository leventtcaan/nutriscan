"""Run the matching exam and write reproducible reports."""
import difflib
import json
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

from nutriscan import text
from nutriscan.api.versions import build_versions
from nutriscan.matching import Dictionary

from . import metrics

DESCRIPTIVE_BELOW = 30          # subgroups smaller than this are reported descriptively only (09 §4)
METRIC_LABELS = {
    "top1_accuracy": "İlk aday doğruluğu",
    "coverage": "Kapsama",
    "precision_among_accepted": "Kabul edilenlerde isabet",
    "false_acceptance": "Yanlış kabul oranı",
    "abstention": "Çekimserlik",
    "recall_at_5": "Recall@5",
}


def dictionary_method(dictionary=None):
    dictionary = Dictionary() if dictionary is None else dictionary

    def match(raw):
        mentions, _, _ = text.split_label(raw)
        if len(mentions) > 1:
            raise ValueError(f"one record must hold one mention, got {len(mentions)}: {raw!r}")
        norm = mentions[0].norm if mentions else text.normalize(raw)
        accepted = dictionary.match(norm).concept_id or None
        candidates = [accepted] if accepted is not None else []
        for key in difflib.get_close_matches(norm, dictionary.keys_all, n=len(dictionary.keys_all), cutoff=0.0):
            concept = dictionary.index[key][0]
            if concept not in candidates:
                candidates.append(concept)
            if len(candidates) == 5:
                break
        return accepted, candidates

    return match


def run(records, method):
    items = []
    for record in records:
        try:
            accepted, candidates = method(record["raw"])
        except ValueError as error:
            raise ValueError(f"{record['id']}: {error}") from None
        gold = record["gold"]
        items.append(metrics.MatchItem(record["id"], gold["status"], gold["concept_id"], accepted, candidates))
    return items


def _metric_table(report):
    lines = [
        f"Değerlendirilen ifade sayısı **{report['n']}**. Belirsiz etiket sayısı **{report['excluded_ambiguous']}**.",
        "",
        "| Metrik | Değer | %95 güven aralığı |",
        "| --- | ---: | ---: |",
    ]
    for key, label in METRIC_LABELS.items():
        rate = report[key]
        value, interval = "—", "—"
        if rate["ci"] is not None:
            value = f"{rate['value']:.2%}"
            low, high = rate["ci"]
            interval = f"{low:.2%} – {high:.2%}"
        lines.append(f"| {label} | {value} | {interval} |")
    return lines


def write_report(out_dir, method_name, split_name, records, method, split_hash):
    records = list(records)
    items = run(records, method)
    report = metrics.matching_report(items)
    payload = {
        "method": method_name,
        "split": split_name,
        "split_sha256": split_hash,
        "versions": build_versions([]),
        "command": sys.argv,
        "metrics": report,
        "items": [
            {"id": item.id, "gold": {"status": item.gold_status, "concept_id": item.gold_concept},
             "accepted": item.accepted_concept, "candidates": item.candidates}
            for item in items
        ],
    }

    lines = [f"# Eşleme sınavı — yöntem {method_name}, {split_name}", "",
             f"Ayrımın SHA-256 karması `{split_hash}`.", "", *_metric_table(report)]
    strata = defaultdict(list)
    for record, item in zip(records, items):
        if "stratum" in record:
            strata[record["stratum"]].append(item)
    for stratum, group in sorted(strata.items()):
        stratum_report = metrics.matching_report(group)
        note = [f"*n < {DESCRIPTIVE_BELOW}: yalnız betimsel (09 §4).*", ""] if stratum_report["n"] < DESCRIPTIVE_BELOW else []
        lines.extend(["", f"## {stratum}", "", *note, *_metric_table(stratum_report)])

    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    output = out_dir / f"{date.today().isoformat()}-{method_name}-{split_name}"
    output.with_suffix(".json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    output.with_suffix(".md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return output
