"""Run reviewed rule-exam scenarios through the product pipeline."""
import json
import shlex
import sys
from datetime import date
from math import isfinite
from pathlib import Path

import yaml
from nutriscan import pipeline, rules as rule_table
from nutriscan.api.versions import build_versions
from nutriscan.codes import nutrient_from_api

from . import metrics

NUTRIENTS = ("sugars_g", "salt_g", "sodium_g", "carbohydrate_g")


def load(directory):
    directory = Path(directory)
    if not directory.is_dir():
        raise ValueError(f"{directory}: expected a scenario directory")

    scenarios = []
    ids = set()
    for path in sorted(directory.glob("*.yaml")):
        try:
            scenario = yaml.safe_load(path.read_text(encoding="utf-8"))
        except yaml.YAMLError as error:
            raise ValueError(f"{path.name}: invalid YAML: {error}") from error
        if not isinstance(scenario, dict):
            raise ValueError(f"{path.name}: expected a mapping with id, icindekiler, beklenen, yazan and kontrol_eden")
        for field in ("id", "icindekiler", "yazan", "kontrol_eden"):
            value = scenario.get(field)
            if not isinstance(value, str) or (field != "icindekiler" and not value.strip()):
                raise ValueError(f"{path.name}: invalid {field}")
        if scenario["yazan"].strip().casefold() == scenario["kontrol_eden"].strip().casefold():
            raise ValueError(f"{path.name}: kontrol_eden must differ from yazan")

        expected = scenario.get("beklenen")
        if not isinstance(expected, dict) or not expected:
            raise ValueError(f"{path.name}: beklenen must be a non-empty mapping")
        for condition, entry in expected.items():
            label = entry.get("sonuc") if isinstance(entry, dict) else None
            if not isinstance(label, str) or label not in metrics.SEVERITY:
                raise ValueError(f"{path.name}: invalid beklenen.{condition}.sonuc")

        nutrition = scenario.get("besin")
        if nutrition is not None:
            if not isinstance(nutrition, dict):
                raise ValueError(f"{path.name}: besin must be a mapping")
            for field, value in nutrition.items():
                if field == "basis":
                    if value not in ("per_100g", "per_100ml"):
                        raise ValueError(f"{path.name}: invalid besin.basis")
                elif field not in NUTRIENTS:
                    raise ValueError(f"{path.name}: unknown besin.{field}")
                elif value is not None and not (type(value) in (int, float) and isfinite(value)):
                    raise ValueError(f"{path.name}: besin.{field} must be a number")

        scenario_id = scenario["id"]
        if scenario_id in ids:
            raise ValueError(f"{path.name}: duplicate id {scenario_id!r}")
        ids.add(scenario_id)
        scenarios.append(scenario)
    return scenarios


def run(scenarios, rules=None, include_drafts=False, dictionary=None):
    if rules is None:
        rules = rule_table.load_rules(include_drafts=include_drafts)
        mode = "drafts (dry run)" if include_drafts else "product"
    else:
        mode = "supplied rules"
        include_drafts = True

    known = {row["durum"] for row in rule_table.load_rules(include_drafts=True)} | {row["durum"] for row in rules}
    cases = []
    for scenario in scenarios:
        expected = scenario["beklenen"]
        unknown = sorted(set(expected) - known)
        if unknown:
            raise ValueError(f"{scenario['id']}: unknown condition id(s) {', '.join(unknown)}")
        nutrition = scenario.get("besin") or {}
        values = {nutrient_from_api(field): nutrition[field] for field in NUTRIENTS if field in nutrition}
        results = pipeline.analyze(
            scenario["icindekiler"], values, nutrition.get("basis") == "per_100ml", list(expected),
            dictionary=dictionary, rules=rules, include_drafts=include_drafts,
        ).results
        for condition, entry in expected.items():
            actual = results[condition]
            cases.append({
                "scenario": scenario["id"],
                "condition": condition,
                "expected": entry["sonuc"],
                "actual": actual["sonuc"],
                "expected_reason": entry.get("gerekce"),
                "actual_reasons": [reason["neden"] for reason in actual["kurallar"]],
            })
    scores = [{"expected": case["expected"], "actual": case["actual"]} for case in cases]
    return {"mode": mode, "cases": cases, "metrics": metrics.scenario_report(scores)}


def write_report(out_dir, result) -> Path:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"{date.today().isoformat()}-kural-sinavi"
    data = {**result, "versions": build_versions([]), "command": shlex.join(sys.orig_argv)}
    path.with_suffix(".json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    lines = ["# Kural sınavı", "", f"Mod `{result['mode']}`", "",
             "| Ölçüt | Sayı | Oran | %95 güven aralığı |", "|---|---:|---:|---:|"]
    rates = result["metrics"]
    for key, title in (("missed_warning", "Kaçırılan uyarı"), ("unnecessary_warning", "Gereksiz uyarı"),
                       ("unverified", "Doğrulanamadı"), ("exact_match", "Tam eşleşme")):
        rate = rates[key]
        value, interval = "—", "—"
        if rate["ci"] is not None:
            low, high = rate["ci"]
            value, interval = f"{rate['value']:.1%}", f"{low:.1%} – {high:.1%}"
        lines.append(f"| {title} | {rate['k']}/{rate['n']} | {value} | {interval} |")

    lines.extend(["", "| Senaryo | Durum | Beklenen | Sistem |", "|---|---|---|---|"])
    for case in result["cases"]:
        lines.append("| {scenario} | {condition} | {expected} | {actual} |".format(**case))
    path.with_suffix(".md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path
