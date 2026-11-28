"""Render and verify Turkish explanations of structured analysis results."""
import json
import re
import tomllib
from dataclasses import dataclass
from pathlib import Path

from .. import codes, config
from ..types import Outcome

__all__ = ["TemplateExplainer", "Explanation", "guard", "load_settings", "Settings"]

_TR_LOWER = str.maketrans({"İ": "i", "I": "ı"})
_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
_FALLBACK = "Ayrıntılar her durumun kartında."


@dataclass(frozen=True)
class Settings:
    max_length: int
    banned: tuple[str, ...]
    outcome_synonyms: tuple[str, ...]
    short_form: str


@dataclass(frozen=True)
class Explanation:
    text_tr: str
    generator: str
    guard_passed: bool


def load_settings(path=None) -> Settings:
    with open(config.explanation_settings_path() if path is None else path, "rb") as file:
        values = tomllib.load(file)
    return Settings(values["max_karakter"], tuple(values["yasakli"]),
                    tuple(values["sonuc_esanlamlilari"]), values["kisa_bicim"])


def _lower_tr(text: str) -> str:
    return text.translate(_TR_LOWER).lower()


_OUTCOME_LABEL = re.compile(r"\b(?:" + "|".join(re.escape(_lower_tr(outcome.value)) for outcome in Outcome) + r")\b")


def _numbers(text: str) -> set[float]:
    return {float(number.replace(",", ".")) for number in _NUMBER.findall(text)}


def guard(text, results, condition_names, settings=None) -> list[str]:
    settings = load_settings() if settings is None else settings
    normalized = _lower_tr(text)
    violations = []
    if len(text) > settings.max_length:
        violations.append("too_long")

    names = {_lower_tr(name): condition_id for condition_id, name in condition_names.items()}
    expected = {result["condition_id"]: _lower_tr(result["outcome_label_tr"]) for result in results}
    if any(name in normalized for name, condition_id in names.items() if condition_id not in expected):
        violations.append("out_of_scope")

    if names:
        alternatives = "|".join(re.escape(name) for name in sorted(names, key=len, reverse=True))
        parts = re.split(f"({alternatives})", normalized)
        for name, segment in zip(parts[1::2], parts[2::2]):
            if (expected_label := expected.get(names[name])) is None:
                continue
            label = _OUTCOME_LABEL.search(segment)
            if label is None or label.group() != expected_label:
                violations.append("outcome_mismatch")
                break

    without_labels = _OUTCOME_LABEL.sub("", normalized)
    if any(_lower_tr(synonym) in without_labels for synonym in settings.outcome_synonyms):
        violations.append("outcome_synonym")
    if any(re.search(r"\b" + re.escape(_lower_tr(root)), normalized) for root in settings.banned):
        violations.append("banned_word")
    if (numbers := _numbers(text)) and not numbers <= _numbers(json.dumps(results, ensure_ascii=False)):
        violations.append("invented_number")
    return violations


class TemplateExplainer:
    def __init__(self, condition_names, templates_dir=None, settings=None):
        self.condition_names = dict(condition_names)
        self.templates_dir = Path(__file__).with_name("templates") if templates_dir is None else Path(templates_dir)
        self.settings = load_settings() if settings is None else settings

    def _template(self, condition_id, outcome, reason):
        if reason is not None:
            rule_type = reason["rule_type"]
            for name in (f"{condition_id}.{outcome}.{rule_type}", f"{outcome}.{rule_type}"):
                path = self.templates_dir / f"{name}.tr.txt"
                if path.is_file():
                    return path.read_text(encoding="utf-8").strip()
        return (self.templates_dir / f"{outcome}.tr.txt").read_text(encoding="utf-8").strip()

    def explain(self, results, timeout_s=None) -> Explanation:
        sentences, slots_by_condition = [], []
        for result in results:
            condition_id, outcome = result["condition_id"], result["outcome"]
            reason = next((reason for reason in result["reasons"] if reason["outcome"] == outcome), None)
            slots = {
                "durum": self.condition_names[condition_id],
                "sonuc": result["outcome_label_tr"],
                "gerekce": reason["detail"].removesuffix(".") if reason is not None else "ayrıntı yok",
                "kaynak": reason["source"]["document"] if reason is not None else "",
                "eksik": ", ".join(codes.nutrient_label_tr(codes.nutrient_from_api(field))
                                  for field in result.get("missing_inputs", [])),
            }
            slots_by_condition.append(slots)
            sentences.append(self._template(condition_id, outcome, reason).format(**slots))

        text = " ".join(sentences)
        if len(text) <= self.settings.max_length and not guard(text, results, self.condition_names, self.settings):
            return Explanation(text, "template", True)

        short_text = " ".join(self.settings.short_form.format(**slots) for slots in slots_by_condition)
        if not guard(short_text, results, self.condition_names, self.settings):
            return Explanation(short_text, "template", True)
        return Explanation(_FALLBACK, "template", False)
