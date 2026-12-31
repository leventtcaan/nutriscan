"""Render and verify Turkish explanations of structured analysis results."""
import re
import tomllib
import unicodedata
from dataclasses import dataclass
from decimal import Decimal
from functools import cache
from pathlib import Path
from string import Formatter

from .. import config
from ..rules import MAY_CONTAIN_FALLBACK_REASON, NOTHING_RECOGNISED_REASON, SCOPE_REASON, UNKNOWN_REASON
from ..types import Outcome

__all__ = ["TemplateExplainer", "Explanation", "guard", "load_settings", "Settings", "vocabulary"]

_TEMPLATES = Path(__file__).with_name("templates")
_TR_LOWER = str.maketrans({"İ": "i", "I": "ı"})
_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
_FALLBACK = "Ayrıntılar her durumun kartında."


@dataclass(frozen=True)
class Settings:
    max_length: int
    banned: tuple[str, ...]
    outcome_synonyms: tuple[str, ...]
    short_form: str
    missing_names: dict[str, str]
    word_banned: tuple[str, ...] = ()


@dataclass(frozen=True)
class Explanation:
    text_tr: str
    generator: str
    guard_passed: bool


def load_settings(path=None) -> Settings:
    if path is None:
        path = config.explanation_settings_path()
        if not path.exists():
            path = Path(__file__).with_name("aciklama.default.toml")
    with open(path, "rb") as file:
        values = tomllib.load(file)
    return Settings(values["max_karakter"], tuple(values["yasakli"]),
                    tuple(values["sonuc_esanlamlilari"]), values["kisa_bicim"], values["eksik_adlari"],
                    tuple(values.get("kelime_yasakli", ())))


def _lower_tr(text: str) -> str:
    return unicodedata.normalize("NFC", text).translate(_TR_LOWER).lower()


_OUTCOME_LABEL = re.compile(r"\b(?:" + "|".join(re.escape(_lower_tr(outcome.value)) for outcome in Outcome) + r")\b")


def _numbers(text: str) -> set[Decimal]:
    return {Decimal(number.replace(",", ".")) for number in _NUMBER.findall(text)}


def vocabulary(dictionary) -> frozenset[str]:
    return frozenset(term for term in dictionary.keys_tr if len(term) >= 3)


@cache
def _template_literals() -> tuple[str, ...]:
    formatter = Formatter()
    return tuple(_lower_tr(literal)
                 for path in _TEMPLATES.glob("*.tr.txt")
                 for literal, *_ in formatter.parse(path.read_text(encoding="utf-8")) if literal)


def _has_unlisted_ingredient(text, terms, mentions, details, names, missing_names=()) -> bool:
    allowed_texts = [*details, *names, *_template_literals(), *map(_lower_tr, missing_names)]
    for mention in mentions or ():
        fields = (mention.get("raw"), mention.get("normalized"), (mention.get("match") or {}).get("concept_name_tr"))
        allowed_texts.extend(_lower_tr(field) for field in fields if field)

    for term in map(_lower_tr, terms):
        if len(term) < 3 or term not in text:
            continue
        pattern = re.compile(rf"(?<!\w){re.escape(term)}(?!\w)")
        if pattern.search(text) and not any(pattern.search(allowed) for allowed in allowed_texts):
            return True
    return False


def guard(text, results, condition_names, settings=None, mentions=None, vocabulary=None) -> list[str]:
    settings = load_settings() if settings is None else settings
    normalized = _lower_tr(text)
    violations = []
    if len(text) > settings.max_length:
        violations.append("too_long")

    reasons = [reason for result in results for reason in result["reasons"]]
    details = [_lower_tr(reason["detail"]) for reason in reasons]
    # A reason quoted word for word is the rule table's reviewed text ("ürün uygunluğunu göstermez"), not a claim of the
    # writer. An outcome label inside it still counts: it can come from the package.
    own = normalized
    for quoted in sorted((detail.removesuffix(".") for detail in details), key=len, reverse=True):
        if quoted:
            own = own.replace(quoted, " ".join(_OUTCOME_LABEL.findall(quoted)))

    names = {_lower_tr(name): condition_id for condition_id, name in condition_names.items()}
    expected = {result["condition_id"]: _lower_tr(result["outcome_label_tr"]) for result in results}

    if names:
        alternatives = "|".join(re.escape(name) for name in sorted(names, key=len, reverse=True))
        parts = re.split(f"({alternatives})", own)
        if _OUTCOME_LABEL.search(parts[0]):
            violations.append("outcome_mismatch")       # a label before the first condition binds to nothing
        if any(names[name] not in expected for name in parts[1::2]):
            violations.append("out_of_scope")
        if set(expected) - {names[name] for name in parts[1::2]}:
            violations.append("missing_condition")      # a dropped condition hides its result
        for name, segment in zip(parts[1::2], parts[2::2]):
            if (expected_label := expected.get(names[name])) is None:
                continue
            if set(_OUTCOME_LABEL.findall(segment)) != {expected_label}:
                violations.append("outcome_mismatch")
                break

    without_labels = _OUTCOME_LABEL.sub("", own)
    if any(_lower_tr(synonym) in without_labels for synonym in settings.outcome_synonyms):
        violations.append("outcome_synonym")
    if any(re.search(r"\b" + re.escape(_lower_tr(root)), normalized) for root in settings.banned):
        violations.append("banned_word")
    documents = {_lower_tr(reason["source"]["document"]) for reason in reasons}
    without_documents = normalized
    for document in sorted(documents, key=len, reverse=True):
        if document:
            without_documents = without_documents.replace(document, " ")
    if _numbers(without_documents) - _numbers(" ".join(details)):
        violations.append("invented_number")
    if vocabulary is not None and _has_unlisted_ingredient(normalized, vocabulary, mentions, details, names,
                                                           settings.missing_names.values()):
        violations.append("ingredient_out_of_scope")
    if _presents_may_contain_as_ingredient(normalized, mentions):
        violations.append("may_contain_as_presence")
    return violations


def _presents_may_contain_as_ingredient(text, mentions) -> bool:
    names = {"ingredient": set(), "may_contain": set()}
    for mention in mentions or ():
        if (name := (mention.get("match") or {}).get("concept_name_tr")) and mention.get("kind") in names:
            names[mention["kind"]].add(_lower_tr(name))
    return any(re.search(rf"(?<!\w){re.escape(name)}\s+(?:içerir|var|bulunur)(?!\w)", text)
               for name in names["may_contain"] - names["ingredient"])


def _template_type(reason):
    rule_type = reason["rule_type"]
    if rule_type == "uncertainty":
        detail = reason["detail"]
        for prefix, template_type in ((SCOPE_REASON, "scope"), (UNKNOWN_REASON, "unknown"),
                                      (NOTHING_RECOGNISED_REASON, "nothing")):
            if detail.startswith(prefix):
                return template_type
        if MAY_CONTAIN_FALLBACK_REASON in detail:
            return "may_contain_fallback"
    return rule_type


class TemplateExplainer:
    def __init__(self, condition_names, templates_dir=None, settings=None, vocabulary=None):
        self.condition_names = dict(condition_names)
        self.templates_dir = _TEMPLATES if templates_dir is None else Path(templates_dir)
        self.settings = load_settings() if settings is None else settings
        self.vocabulary = vocabulary

    def _template(self, condition_id, outcome, template_type):
        if template_type is not None:
            for name in (f"{condition_id}.{outcome}.{template_type}", f"{outcome}.{template_type}"):
                path = self.templates_dir / f"{name}.tr.txt"
                if path.is_file():
                    return path.read_text(encoding="utf-8").strip()
        return (self.templates_dir / f"{outcome}.tr.txt").read_text(encoding="utf-8").strip()

    def explain(self, results, timeout_s=None, mentions=None) -> Explanation:
        sentences, slots_by_condition = [], []
        for result in results:
            condition_id, outcome = result["condition_id"], result["outcome"]
            reason = next((reason for reason in result["reasons"] if reason["outcome"] == outcome), None)
            template_type = _template_type(reason) if reason is not None else None
            slots = {
                "durum": self.condition_names[condition_id],
                "sonuc": result["outcome_label_tr"],
                "gerekce": reason["detail"].removesuffix(".") if reason is not None else "ayrıntı yok",
                "kaynak": reason["source"]["document"] if reason is not None else "",
                "eksik": ", ".join(self.settings.missing_names[field] for field in result.get("missing_inputs", [])),
                # D4 raise "içerebilir: süt (bu durum için 'içerebilir' kuralı yok)" → "süt": recognised mentions only
                "ifadeler": (reason["detail"].removeprefix("içerebilir: ").removesuffix(f" ({MAY_CONTAIN_FALLBACK_REASON})")
                             if template_type == "may_contain_fallback" else ""),
            }
            slots_by_condition.append(slots)
            sentences.append(self._template(condition_id, outcome, template_type).format(**slots))

        text = " ".join(sentences)
        if len(text) <= self.settings.max_length and not guard(
            text, results, self.condition_names, self.settings, mentions=mentions, vocabulary=self.vocabulary,
        ):
            return Explanation(text, "template", True)

        short_text = " ".join(self.settings.short_form.format(**slots) for slots in slots_by_condition)
        if not guard(short_text, results, self.condition_names, self.settings, mentions=mentions,
                     vocabulary=self.vocabulary):
            return Explanation(short_text, "template", True)
        return Explanation(_FALLBACK, "template", False)
