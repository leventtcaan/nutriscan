"""Annotator agreement over combined status and concept labels."""
from collections import Counter

TARGET = 0.80


def cohen_kappa(pairs):
    """None when both annotators gave one and the same label throughout: chance agreement is 1 and kappa is 0/0."""
    first_counts, second_counts = Counter(), Counter()
    n = agreements = 0
    for first, second in pairs:
        first_counts[first] += 1
        second_counts[second] += 1
        n += 1
        agreements += first == second
    if not n:
        raise ValueError("Cohen's kappa requires at least one pair")

    # Express both proportions over n squared to keep the counts exact.
    expected = sum(count * second_counts[label] for label, count in first_counts.items())
    total = n * n
    if expected == total:
        return None
    return (n * agreements - expected) / (total - expected)


def annotation_report(records):
    pairs = []
    disagreements = []
    for record in records:
        try:
            first, second = record["annotator_1"], record["annotator_2"]
        except KeyError as error:
            raise ValueError(f"{record.get('id')}: missing {error.args[0]}") from None
        first_label = first["status"], first["concept_id"] or None
        second_label = second["status"], second["concept_id"] or None
        pairs.append((first_label, second_label))
        if first_label != second_label:
            disagreements.append(record["id"])

    kappa = cohen_kappa(pairs)
    return {"n": len(pairs), "kappa": kappa, "disagreements": disagreements,
            "target": TARGET, "meets_target": None if kappa is None else kappa >= TARGET}
