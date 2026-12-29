"""What does a word the dictionary does not know mean? A language model tells it, for the reader only.

The model receives the words and nothing else: no label, no condition, no person. Its answer never reaches the rule
engine, so it cannot change a result (red line 1), and a sentence about health or suitability is dropped (red line 2).
`sources` says which allergens a word can come from. The app uses it to tell "süt listede yok" from "listenin bir kısmı
çözülemedi"; the result stays "Doğrulanamadı" either way."""
import json
import logging
import os
import re
import urllib.request
from collections.abc import Callable
from pathlib import Path

from . import _lower_tr, load_settings

_PROMPT = Path(__file__).with_name("prompts") / "kelime_v2.md"
_URL = "https://api.deepseek.com/chat/completions"
_TIMEOUT_S = 8.0
_MAX_TOKENS = 1500
_MAX_ANSWER_BYTES = 100_000
SOURCES = frozenset({"gluten", "milk", "egg", "peanut", "soy", "tree_nut", "fish", "crustacean", "mollusc", "sesame", "mustard",
                     "celery", "lupin", "sulphite"})
_KINDS = ("ingredient", "other")
_REMEMBERED = 5000     # words of this run, without who asked; the same few come back on every label
_MAX_NAME, _MAX_WHAT, _MAX_LANGUAGE = 60, 140, 20
_log = logging.getLogger("nutriscan.api")


class WordHelpUnavailable(Exception):
    pass


def deepseek(api_key: str, model: str) -> Callable[[str, str], str]:
    def ask(system: str, user: str) -> str:
        body = {"model": model, "temperature": 0, "max_tokens": _MAX_TOKENS, "thinking": {"type": "disabled"},
                "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
        request = urllib.request.Request(_URL, json.dumps(body).encode(), {"Authorization": f"Bearer {api_key}",
                                                                           "Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=_TIMEOUT_S) as response:
            return json.loads(response.read(_MAX_ANSWER_BYTES))["choices"][0]["message"]["content"]
    return ask


class WordHelper:
    def __init__(self, ask: Callable[[str, str], str], settings=None):
        self.ask = ask
        settings = settings or load_settings()
        self._banned = re.compile(r"\b(?:" + "|".join(
            re.escape(_lower_tr(word)) for word in (*settings.banned, *settings.outcome_synonyms, *settings.word_banned)) + ")")
        self._told: dict[str, dict] = {}
        self._prompt = _PROMPT.read_text(encoding="utf-8")

    def explain(self, words: list[str]) -> list[dict]:
        told = dict(self._told)
        missing = [word for word in dict.fromkeys(words) if word not in told]
        if missing:
            answers = self._ask(missing)
            told.update(answers)
            if len(self._told) + len(answers) > _REMEMBERED:
                self._told.clear()
            self._told.update({word: row for word, row in answers.items() if row["known"]})
        return [told[word] for word in words]

    def _ask(self, words: list[str]) -> dict[str, dict]:
        try:
            rows = json.loads(self.ask(self._prompt, json.dumps(words, ensure_ascii=False)))["words"]
        except Exception as exc:                       # never the message: it can carry the words or the key
            _log.warning("word help failed: %s", type(exc).__name__)
            raise WordHelpUnavailable from None
        told = {row["word"]: row for row in rows if isinstance(row, dict) and isinstance(row.get("word"), str)} if isinstance(rows, list) else {}
        return {word: self._checked(word, told.get(word, {})) for word in words}

    def _checked(self, word: str, row: dict) -> dict:
        name = self._clean(row.get("turkish"), word, _MAX_NAME)
        kind, sources = row.get("kind"), row.get("sources")
        if row.get("known") is not True or not (name or kind == "other"):
            return {"word": word, "known": False}
        checked = {"word": word, "known": True, "language_tr": self._clean(row.get("language"), word, _MAX_LANGUAGE),
                   "name_tr": name, "what_tr": self._clean(row.get("what"), word, _MAX_WHAT)}
        if kind in _KINDS:
            checked["kind"] = kind
        # A code we do not know may stand for one we do: then nothing is said, which nobody may read as "none".
        if isinstance(sources, list) and all(isinstance(code, str) and code in SOURCES for code in sources):
            checked["sources"] = sorted(set(sources))
        return checked

    def _clean(self, text, word: str, limit: int) -> str:
        """The text, or "" when it is too long, carries a link, a number the word does not have, or a banned word."""
        if not isinstance(text, str) or len(text) > limit or "://" in text or not text.isprintable():
            return ""
        invented = set(re.findall(r"\d+", text)) - set(re.findall(r"\d+", word))
        return "" if invented or self._banned.search(_lower_tr(text)) else text.strip()


def helper_from_env() -> WordHelper | None:
    """Off unless a key is set. The deployment names the model (NFR-9)."""
    key = (os.environ.get("NUTRISCAN_WORDS_API_KEY") or "").strip()
    if not key:
        return None
    model = (os.environ.get("NUTRISCAN_WORDS_MODEL") or "").strip()
    if not model:
        raise RuntimeError("NUTRISCAN_WORDS_MODEL must name the model when NUTRISCAN_WORDS_API_KEY is set.")
    return WordHelper(deepseek(key, model))
