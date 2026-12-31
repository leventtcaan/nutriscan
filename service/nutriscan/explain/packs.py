"""A package nobody knows: a language model copies what is printed on its photo (Ö-28).

The model receives the photos and nothing else: no condition, no person, no barcode. It copies; it does not judge, and
what it copied goes through the same rules as every label. It can misread a word or finish a hidden one, so its text
counts like any other machine reading: it may bring a warning, never "Engel bulunmadı" (red lines 1 and 3).
The photos are not kept or logged here. How well it reads: docs/arastirma/urun-verisi.md."""
import json
import logging
import math
import os
import re
import threading
import time
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

_PROMPT = Path(__file__).with_name("prompts") / "paket_v1.md"
_URL = "https://api.deepseek.com/chat/completions"
_TIMEOUT_S = 20.0
_MAX_TOKENS = 3000
_MAX_ANSWER_BYTES = 200_000
_MAX_NAME, _MAX_LIST, _MAX_STATEMENT, _MAX_STATEMENTS = 120, 4000, 200, 6
MAX_PARALLEL = 4                         # a slow provider may hold this many requests, never the threads of /v1/analyses
DEFAULT_PER_DAY = "500"                  # for everybody together: each photo costs money
GRAMS = ("fat_g", "saturated_fat_g", "carbohydrate_g", "sugars_g", "protein_g", "salt_g")
_MOST = {**dict.fromkeys(GRAMS, 100), "energy_kcal": 900}
_UNREAD = re.compile(r"[^\s,;()\[\]]*\[\?\][^\s,;()\[\]]*")
_LETTERS = re.compile(r"[^\W\d_]{3,}")
_log = logging.getLogger("nutriscan.api")


class PackUnreadable(Exception):
    pass


@dataclass(frozen=True)
class ReadPack:
    name: str | None
    brand: str | None
    ingredients_text: str | None
    complete: bool                        # the whole list is on the photo and every word was read
    statements: tuple[str, ...]           # "Eser miktarda süt içerebilir."
    basis: str | None                     # per_100g | per_100ml
    nutrition: dict = field(default_factory=dict)


def deepseek(api_key: str, model: str) -> Callable[[str, list[str]], str]:
    def ask(system: str, photos: list[str]) -> str:
        content = [{"type": "text", "text": "Aynı paketin fotoğrafları. İlkinden sonrakiler onun yakından görünüşü olabilir."},
                   *({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{photo}"}} for photo in photos)]
        body = {"model": model, "temperature": 0, "max_tokens": _MAX_TOKENS, "thinking": {"type": "disabled"},
                "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}]}
        request = urllib.request.Request(_URL, json.dumps(body).encode(), {"Authorization": f"Bearer {api_key}",
                                                                           "Content-Type": "application/json"})
        give_up = time.monotonic() + _TIMEOUT_S
        with urllib.request.urlopen(request, timeout=_TIMEOUT_S) as response:
            return json.loads(read_until(give_up, response, _MAX_ANSWER_BYTES))["choices"][0]["message"]["content"]
    return ask


def read_until(give_up: float, response, most: int) -> bytes:
    """At most `most` bytes of the answer. The timeout of a connection starts again with every byte, so an answer that drips
    would hold its slot without end."""
    body = b""
    while len(body) < most and (part := response.read1(most - len(body))):
        body += part
        if time.monotonic() > give_up:
            raise TimeoutError
    return body


def clean(value, limit):
    """One clean line, or None when it says nothing or is longer than such a thing can be."""
    if not isinstance(value, str):
        return None
    text = re.sub(r"\s+", " ", _UNREAD.sub("", value))
    text = re.sub(r"(?:\s*,)+", ",", text).strip(" ,;")
    return text if _LETTERS.search(text) and len(text) <= limit else None


def _nutrition(value):
    if not isinstance(value, dict) or value.get("basis") not in ("per_100g", "per_100ml"):
        return None, {}
    numbers = {name: float(number) for name, most in _MOST.items()
               if type(number := value.get(name)) in (int, float) and math.isfinite(number) and 0 <= number <= most}
    return (value["basis"], numbers) if numbers else (None, {})


class OverBudget(Exception):
    pass


class Budget:
    """`with budget:` around each paid question: a few at a time, so many a day."""

    def __init__(self, per_day, day=date.today):
        self._per_day, self._day = per_day, day
        self._slots, self._lock = threading.BoundedSemaphore(MAX_PARALLEL), threading.Lock()
        self._used = (None, 0)

    def __enter__(self):
        if not self._slots.acquire(blocking=False):
            raise OverBudget
        with self._lock:
            today, used = self._day(), self._used[1] if self._used[0] == self._day() else 0
            self._used = (today, used + 1)
        if used >= self._per_day:
            self._slots.release()
            raise OverBudget

    def __exit__(self, *_):
        self._slots.release()


class PackReader:
    """`ask(instructions, photos as base64 JPEG)` returns the model's answer."""

    def __init__(self, ask: Callable[[str, list[str]], str], per_day=int(DEFAULT_PER_DAY), day=date.today):
        self.ask, self._budget = ask, Budget(per_day, day)
        self._prompt = _PROMPT.read_text(encoding="utf-8")

    def read(self, photos: list[str]) -> ReadPack | None:
        """What stands on the package; None when the photos show no product."""
        try:
            with self._budget:
                answer = json.loads(self.ask(self._prompt, photos))
            if not isinstance(answer, dict):
                raise ValueError
        except OverBudget:
            _log.warning("pack reading stopped: limit")
            raise PackUnreadable from None
        except Exception as exc:                       # never the message: it can carry the key or what was read
            _log.warning("pack reading failed: %s", type(exc).__name__)
            raise PackUnreadable from None
        printed = answer.get("ingredients_text")
        ingredients = clean(printed, _MAX_LIST)
        said = answer.get("statements")
        statements = [text for each in (said if isinstance(said, list) else [])[:_MAX_STATEMENTS] if (text := clean(each, _MAX_STATEMENT))]
        basis, nutrition = _nutrition(answer.get("nutrition"))
        pack = ReadPack(clean(answer.get("name"), _MAX_NAME), clean(answer.get("brand"), _MAX_NAME), ingredients,
                        bool(ingredients) and answer.get("complete") is True and "[?]" not in printed, tuple(statements), basis, nutrition)
        return pack if pack.name or pack.ingredients_text or pack.statements or pack.nutrition else None


def reader_from_env() -> PackReader | None:
    """Off unless a key is set. Apart from the key for words: sending photos is a decision of its own."""
    key = (os.environ.get("NUTRISCAN_PACKS_API_KEY") or "").strip()
    if not key:
        return None
    model = (os.environ.get("NUTRISCAN_PACKS_MODEL") or "").strip()
    if not model:
        raise RuntimeError("NUTRISCAN_PACKS_MODEL must name the model when NUTRISCAN_PACKS_API_KEY is set.")
    return PackReader(deepseek(key, model), per_day=int(os.environ.get("NUTRISCAN_PACKS_PER_DAY") or DEFAULT_PER_DAY))
