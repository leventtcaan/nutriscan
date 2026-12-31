"""Run reviewed rule-exam scenarios through the product pipeline."""
import hashlib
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
from nutriscan.matching import Dictionary

from . import metrics, served

NUTRIENTS = ("sugars_g", "salt_g", "sodium_g", "carbohydrate_g")
TOP_LEVEL = {"id", "urun", "icindekiler", "besin", "beklenen", "yazan", "kontrol_eden", "yazildi"}


class _UniqueKeyLoader(yaml.SafeLoader):
    """SafeLoader that rejects duplicate mapping keys (PyYAML silently keeps the last one)."""

    def construct_mapping(self, node, deep=False):
        seen = set()
        for key_node, _ in node.value:
            key = self.construct_object(key_node, deep=True)
            if key in seen:
                raise yaml.YAMLError(f"duplicate key {key!r} (line {key_node.start_mark.line + 1})")
            seen.add(key)
        return super().construct_mapping(node, deep)


def load(directory):
    directory = Path(directory)
    if not directory.is_dir():
        raise ValueError(f"{directory}: expected a scenario directory")

    yml = sorted(path.name for path in directory.glob("*.yml"))
    if yml:
        raise ValueError(f"{', '.join(yml)}: use the .yaml extension (these files would be skipped)")

    scenarios = []
    ids = set()
    for path in sorted(directory.glob("*.yaml")):
        try:
            scenario = yaml.load(path.read_text(encoding="utf-8"), Loader=_UniqueKeyLoader)
        except yaml.YAMLError as error:
            raise ValueError(f"{path.name}: invalid YAML: {error}") from error
        if not isinstance(scenario, dict):
            raise ValueError(f"{path.name}: expected a mapping with id, icindekiler, beklenen, yazan and kontrol_eden")
        unknown = sorted(set(scenario) - TOP_LEVEL, key=str)
        if unknown:
            raise ValueError(f"{path.name}: unknown key(s) {', '.join(map(str, unknown))}")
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
            for field in ("gerekce", "kaynak"):
                if not isinstance(entry.get(field), str) or not entry[field].strip():
                    raise ValueError(f"{path.name}: beklenen.{condition}.{field} must be a non-empty string")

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
                elif value is not None and value < 0:
                    raise ValueError(f"{path.name}: besin.{field} must not be negative")
            if any(field in nutrition for field in NUTRIENTS) and "basis" not in nutrition:
                raise ValueError(f"{path.name}: besin.basis is required when a nutrient is given")

        scenario_id = scenario["id"]
        if scenario_id in ids:
            raise ValueError(f"{path.name}: duplicate id {scenario_id!r}")
        ids.add(scenario_id)
        scenarios.append(scenario)
    if not scenarios:
        raise ValueError(f"{directory}: no scenarios found")
    return scenarios


def run(scenarios, rules=None, include_drafts=False, dictionary=None):
    if rules is None:
        rules = rule_table.load_rules(include_drafts=include_drafts)
        mode = "drafts (dry run)" if include_drafts else "product"
    else:
        mode = "supplied rules"
        include_drafts = True
    dictionary = Dictionary(include_drafts=include_drafts) if dictionary is None else dictionary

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
    canonical = json.dumps(scenarios, ensure_ascii=False, sort_keys=True, default=str)
    return {"mode": mode, "dictionary_drafts": dictionary.include_drafts, "cases": cases, "metrics": metrics.scenario_report(scores),
            "rules_used": rules if include_drafts else rule_table.active_rules(rules),
            "n_scenarios": len(scenarios), "scenarios_sha256": hashlib.sha256(canonical.encode("utf-8")).hexdigest()}


MODE_SUFFIX = {"product": "", "drafts (dry run)": "-taslak", "supplied rules": "-verilen"}


def _conditional_rates(cases):
    warned = [case for case in cases if case["expected"] in metrics.WARNINGS]
    allowed = [case for case in cases if case["expected"] != "Uygun değil"]
    missed = sum(metrics.SEVERITY[case["actual"]] < metrics.SEVERITY[case["expected"]] for case in warned)
    unnecessary = sum(metrics.SEVERITY[case["actual"]] > metrics.SEVERITY[case["expected"]] for case in allowed)
    return {"missed_warning": metrics.rate(missed, len(warned)),
            "unnecessary_warning": metrics.rate(unnecessary, len(allowed))}


def write_report(out_dir, result) -> Path:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"{date.today().isoformat()}-kural-sinavi{MODE_SUFFIX[result['mode']]}"
    conditional = _conditional_rates(result["cases"])
    data = {**{key: value for key, value in result.items() if key != "rules_used"},
            "conditional": conditional, "versions": build_versions(result["rules_used"], drafts=result["dictionary_drafts"]),
            "command": shlex.join(sys.orig_argv)}
    path.with_suffix(".json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    lines = ["# Kural sınavı", "", f"Mod `{result['mode']}`. Sözlük: **{served.DICTIONARY_LABELS[result['dictionary_drafts']]}**.", "", f"Senaryo sayısı {result['n_scenarios']}, SHA-256 `{result['scenarios_sha256']}`.", "",
             "| Ölçüt | Sayı | Oran | %95 güven aralığı |", "|---|---:|---:|---:|"]
    rates = result["metrics"]
    for key, title, rate in (
            ("missed_warning", "Kaçırılan uyarı (tüm durumlar)", rates["missed_warning"]),
            ("unnecessary_warning", "Gereksiz uyarı (tüm durumlar)", rates["unnecessary_warning"]),
            ("missed_warning", "Kaçırılan uyarı (beklenen Dikkat/Uygun değil olanlar içinde)", conditional["missed_warning"]),
            ("unnecessary_warning", "Gereksiz uyarı (beklenen Uygun değil olmayanlar içinde)", conditional["unnecessary_warning"]),
            ("unverified", "Doğrulanamadı", rates["unverified"]),
            ("exact_match", "Tam eşleşme", rates["exact_match"])):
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
