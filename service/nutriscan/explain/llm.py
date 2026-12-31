"""Explain structured analysis results with an optional LLM provider."""
import logging
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Protocol

from ..rules import MAY_CONTAIN_FALLBACK_REASON, NOTHING_RECOGNISED_REASON, SCOPE_REASON, UNKNOWN_REASON
from . import Explanation, _lower_tr, guard

_PROMPT_PATH = Path(__file__).with_name("prompts") / "aciklama_v1.md"
PROMPT_VERSION = _PROMPT_PATH.stem
DEFAULT_EFFORT = "low"
_log = logging.getLogger("nutriscan.api")
_EXECUTOR = ThreadPoolExecutor(max_workers=8, thread_name_prefix="llm")   # wall-clock bound; late calls finish unseen
_RAW_HIT_MARKERS = {"presence": " (bulunan: ", "may_contain": " (içerebilir: "}


class LlmUnavailable(Exception):
    pass


class Provider(Protocol):
    name: str

    def complete(self, system: str, user: str, timeout_s: float) -> str: ...


def _uncertainty_type(detail):
    if detail.startswith(UNKNOWN_REASON):
        return "tanınmayan içerik var"
    if detail.startswith(NOTHING_RECOGNISED_REASON):
        return NOTHING_RECOGNISED_REASON
    if detail.startswith(SCOPE_REASON):
        return SCOPE_REASON
    if detail.endswith(f" ({MAY_CONTAIN_FALLBACK_REASON})"):
        return MAY_CONTAIN_FALLBACK_REASON
    return "belirsizlik"


def build_prompt(results, mentions, condition_names) -> tuple[str, str]:
    ingredient_names = []
    may_contain_names = []
    concepts = {}
    for mention in mentions or ():
        if name := (mention.get("match") or {}).get("concept_name_tr"):
            name = _lower_tr(name)
            concepts[mention.get("id")] = name
            (may_contain_names if mention.get("kind") == "may_contain" else ingredient_names).append(name)

    lines = ["Tanınan içerikler: " + ", ".join(dict.fromkeys(ingredient_names)),
             "İçerebilir uyarısı: " + ", ".join(dict.fromkeys(may_contain_names))]
    for result in results:
        name = condition_names[result["condition_id"]]
        lines.append(f"{name} için {result['outcome_label_tr']}")
        lines.append("Eksik veri: " + ", ".join(result.get("missing_inputs", ())))
        for reason in result["reasons"]:
            if reason["outcome"] != result["outcome"]:
                continue
            rule_type, detail = reason["rule_type"], reason["detail"]
            if rule_type == "uncertainty":
                matched = dict.fromkeys(concepts[mid] for mid in reason.get("mention_ids", ()) if mid in concepts)
                suffix = f" (içerebilir: {', '.join(matched)})" if matched else ""
                lines.append(f"- uncertainty: {_uncertainty_type(detail)}{suffix}")
                continue
            if marker := _RAW_HIT_MARKERS.get(rule_type):
                # The engine appends the matching raw label fragments after this marker.
                detail, separator, _ = detail.partition(marker)
                matched = dict.fromkeys(concepts[mid] for mid in reason.get("mention_ids", ()) if mid in concepts)
                if separator and matched:
                    detail += marker + ", ".join(matched) + ")"
            lines.append(f"- {reason['rule_id']} · {rule_type} · {reason['source']['document']} · {detail}")
    return _PROMPT_PATH.read_text(encoding="utf-8"), "\n".join(lines)


class AnthropicProvider:
    def __init__(self, model, effort=DEFAULT_EFFORT, client=None, api_key=None):
        for name in ("anthropic", "httpx", "httpx2", "httpcore"):      # SDK debug logs print request bodies (health data)
            logger = logging.getLogger(name)
            if logger.getEffectiveLevel() < logging.WARNING:
                logger.setLevel(logging.WARNING)
        if client is None:
            import anthropic

            client = anthropic.Anthropic(api_key=api_key)
        self.name = model
        self.effort = effort
        self.client = client

    def complete(self, system: str, user: str, timeout_s: float) -> str:
        response = self.client.with_options(timeout=timeout_s, max_retries=0).beta.messages.create(
            model=self.name,
            max_tokens=1024,
            system=system,
            messages=[{"role": "user", "content": user}],
            output_config={"effort": self.effort},
        )
        if response.stop_reason in ("refusal", "max_tokens"):
            raise LlmUnavailable(f"Model stopped: {response.stop_reason}")
        text = "".join(block.text for block in response.content if block.type == "text")
        if not text.strip():
            raise LlmUnavailable("Empty model response")
        return text


class LlmExplainer:
    def __init__(self, provider: Provider, template_explainer, condition_names, settings=None,
                 vocabulary=None, timeout_s=2.0):
        self.provider = provider
        self.template_explainer = template_explainer
        self.condition_names = condition_names
        self.settings = settings
        self.vocabulary = vocabulary
        self.timeout_s = timeout_s
        self.status = "ok"             # "unavailable" after a failed or timed-out call, until the provider answers again

    def explain(self, results, timeout_s=None, mentions=None) -> Explanation:
        timeout_s = self.timeout_s if timeout_s is None else timeout_s
        try:
            system, user = build_prompt(results, mentions, self.condition_names)
            future = _EXECUTOR.submit(self.provider.complete, system, user, timeout_s)
            try:
                text = future.result(timeout=timeout_s).strip()
            except BaseException:
                future.cancel()             # still waiting in line: then it is never sent
                self.status = "unavailable"
                raise
            self.status = "ok"
            if text and not guard(text, results, self.condition_names, self.settings,
                                  mentions=mentions, vocabulary=self.vocabulary):
                return Explanation(text, "llm", True)
        except Exception as exc:
            _log.warning("llm explanation failed: %s", type(exc).__name__)
        return self.template_explainer.explain(results, mentions=mentions)
