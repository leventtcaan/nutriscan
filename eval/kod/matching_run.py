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

from . import metrics, served

DESCRIPTIVE_BELOW = 30          # subgroups smaller than this are reported descriptively only (09 §4)
METRIC_LABELS = {
    "top1_accuracy": "İlk aday doğruluğu",
    "coverage": "Kapsama",
    "precision_among_accepted": "Kabul edilenlerde isabet",
    "false_acceptance": "Yanlış kabul oranı",
    "abstention": "Çekimserlik",
    "recall_at_5": "Recall@5",
}


class DictionaryMethod:
    """Method A as the service runs it (served.read), answered with what it accepted.

    The expression comes from a Turkish label, so names in a third language do not count (Dictionary.for_label decides that
    from the whole label, which a record does not hold). When the service splits the expression, the answer is every
    concept it read, joined with "|": one gold concept is then not enough to be right."""

    def __init__(self, dictionary=None):
        self.dictionary = Dictionary(include_drafts=False) if dictionary is None else dictionary
        self._turkish = self.dictionary.for_label(self.dictionary.keys_tr[:1])

    def __call__(self, raw):
        mentions, may, _ = text.split_label(raw)
        said = mentions or may
        if len(said) > 1:
            raise ValueError(f"one record must hold one mention, got {len(said)}: {raw!r}")
        accepted = sorted({x.concept_id for m, x in served.read(self._turkish, raw) if x.concept_id and not m.parent})
        norm = said[0].norm if said else text.normalize(raw)
        return "|".join(accepted) or None, self._candidates(norm, accepted)

    def _candidates(self, norm, accepted):
        candidates = list(accepted)
        for key in difflib.get_close_matches(norm, self.dictionary.keys_all, n=len(self.dictionary.keys_all), cutoff=0.0):
            candidates += [c for c in dict.fromkeys(self.dictionary.index[key]) if c not in candidates]
            if len(candidates) >= 5:
                break
        return candidates[:5]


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
    drafts = method.dictionary.include_drafts
    distinct = len({text.normalize(record["raw"]) for record, item in zip(records, items) if item.gold_status != "belirsiz"})
    payload = {
        "method": method_name,
        "split": split_name,
        "split_sha256": split_hash,
        "versions": build_versions([], drafts=drafts),
        "distinct_expressions": distinct,
        "command": sys.argv,
        "metrics": report,
        "items": [
            {"id": item.id, "gold": {"status": item.gold_status, "concept_id": item.gold_concept},
             "accepted": item.accepted_concept, "candidates": item.candidates}
            for item in items
        ],
    }

    lines = [f"# Eşleme sınavı — yöntem {method_name}, {split_name}", "",
             f"Ayrımın SHA-256 karması `{split_hash}`. Sürüm `{payload['versions']['kb']}`.", "",
             f"Sözlük: **{served.DICTIONARY_LABELS[drafts]}**. Kural kullanılmadı.", "",
             f"Farklı ifade sayısı **{distinct}**. Aynı ifade hep aynı cevabı alır; tekrarlar aralığı olduğundan dar gösterir.", "",
             *_metric_table(report)]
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
    output = out_dir / f"{date.today().isoformat()}-{method_name}-{split_name}{'-taslak' if drafts else ''}"
    output.with_suffix(".json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    output.with_suffix(".md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return output
