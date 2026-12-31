"""The ingredient list of a product whose name is known and nothing else, copied from a page on the web (Ö-30).

The search and the model receive the name and the brand: no photo, no condition, no person. The model only points at the
page and copies. What it returns counts only when it stands on that page word for word, so nothing it remembers or
completes gets through (red line 5): asked from memory it missed half of the warnings (docs/arastirma/urun-verisi.md).
The page can be old or wrong. Its text goes through the same rules as every label and may bring a warning, never
"Engel bulunmadı" (red lines 1 and 3). Nothing found here is stored."""
import json
import logging
import os
import re
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

from ..text import fold, normalize
from .packs import DEFAULT_PER_DAY, Budget, OverBudget, clean

_PROMPT = Path(__file__).with_name("prompts") / "liste_v1.md"
_SEARCH_URL = "https://api.deepseek.com/v1/tools/search"
_ASK_URL = "https://api.deepseek.com/chat/completions"
_SEARCH_TIMEOUT_S, _ASK_TIMEOUT_S = 6.0, 10.0
_MAX_TOKENS, _MAX_ANSWER_BYTES = 1500, 1_000_000
_RESULTS, _MAX_PAGE = 10, 2500
_MAX_LIST, _MAX_STATEMENT, _MAX_STATEMENTS = 4000, 200, 6
WEB_SOURCE, LAW_SOURCE = "web-arama", "tgk-etiketleme-2017"          # data/kaynaklar.csv
_LAW_URL = "https://www.resmigazete.gov.tr/eskiler/2017/01/20170126M1-6.htm"
# Their terms forbid collecting, or they turn programs away (docs/arastirma/urun-verisi.md).
_CLOSED = ("migros.com.tr", "macrocenter.com.tr", "carrefoursa.com", "getir.com", "a101.com.tr", "mopas.com.tr", "bizimtoptan.com.tr")
_PROMISED = re.compile(r"\b(?:gluten|laktoz|sut|seker|yumurta|tuz)s[iu]z\b")
_SIZE = re.compile(r"\d+(?:[.,]\d+)?|\b(?:x|l|lt|ml|cl|li|lu|adet|pet|cam|sise|damacana|bardak|koli|paket)\b|[^\w\s]")
_WATER = {"su": "su", "icme suyu": "içme suyu", "kaynak suyu": "doğal kaynak suyu", "dogal kaynak suyu": "doğal kaynak suyu"}      # not mineral water: what it holds matters
_log = logging.getLogger("nutriscan.api")


class ListUnavailable(Exception):
    pass


@dataclass(frozen=True)
class FoundList:
    ingredients_text: str
    statements: tuple[str, ...]
    source: str
    url: str


def _post(url, body, api_key, timeout):
    request = urllib.request.Request(url, json.dumps(body).encode(), {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read(_MAX_ANSWER_BYTES))


def deepseek(api_key: str, model: str) -> tuple[Callable[[str], list[dict]], Callable[[str, str], str]]:
    def search(query):
        return _post(_SEARCH_URL, {"query": query, "count": _RESULTS}, api_key, _SEARCH_TIMEOUT_S)["results"]

    def ask(system, user):
        body = {"model": model, "temperature": 0, "max_tokens": _MAX_TOKENS, "thinking": {"type": "disabled"},
                "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
        return _post(_ASK_URL, body, api_key, _ASK_TIMEOUT_S)["choices"][0]["message"]["content"]
    return search, ask


def _plain(text):
    """Words alone, so that a line break or another comma is no difference."""
    return " ".join(re.findall(r"[^\W_]+", fold(normalize(text or ""))))


def _stands_in(text, page):
    return f" {_plain(text)} " in f" {page} "


def _open_page(row):
    """The address without its fragment; None for a page we do not read."""
    try:
        parts = urlsplit(row["url"])
        host = parts.hostname or ""
    except (KeyError, TypeError, ValueError, AttributeError):
        return None
    if parts.scheme != "https" or not host or any(host == shop or host.endswith("." + shop) for shop in _CLOSED):
        return None
    return parts._replace(fragment="").geturl()


def _water(name, brand):
    """Water is one ingredient with that name, so its package has no list (Gıda Etiketleme Yönetmeliği md. 22/1-e). Only
    when nothing but the brand and the size stands beside it: "limonlu su" has more in it."""
    said = " ".join(_SIZE.sub(" ", fold(normalize(name))).split())
    made_by = _plain(brand)
    for own in (made_by, made_by.removesuffix(" su")):
        if text := _WATER.get(said.removeprefix(own).strip() if own else said):
            return text
    return None


class ListFinder:
    """`search(query)` returns pages with title, url and summary; `ask(instructions, question)` the model's answer."""

    def __init__(self, search, ask, per_day=int(DEFAULT_PER_DAY), day=date.today):
        self.search, self.ask = search, ask
        self._prompt = _PROMPT.read_text(encoding="utf-8")
        self._budget = Budget(per_day, day)

    def find(self, name: str, brand: str | None) -> FoundList | None:
        """None when no page has the list of this very product."""
        if water := _water(name, brand):
            return FoundList(water, (), LAW_SOURCE, _LAW_URL)
        product = name if not brand or _stands_in(brand, _plain(name)) else f"{brand} {name}"
        try:
            with self._budget:
                rows = self.search(" ".join([product, "içindekiler", "lang:tr", *(f"-site:{shop}" for shop in _CLOSED)]))
                pages = [(url, str(row.get("title") or ""), str(row.get("summary") or "")[:_MAX_PAGE]) for row in rows if (url := _open_page(row))]
                if not pages:
                    return None
                question = {"product": product, "results": [{"no": i, "title": title, "text": text} for i, (_, title, text) in enumerate(pages)]}
                answer = json.loads(self.ask(self._prompt, json.dumps(question, ensure_ascii=False)))
            if not isinstance(answer, dict):
                raise ValueError
        except OverBudget:
            _log.warning("list search stopped: limit")
            raise ListUnavailable from None
        except Exception as exc:                       # never the message: it can carry the key or the product
            _log.warning("list search failed: %s", type(exc).__name__)
            raise ListUnavailable from None
        return self._checked(answer, pages, product, brand)

    @staticmethod
    def _checked(answer, pages, product, brand):
        chosen = answer.get("result")
        if type(chosen) is not int or not 0 <= chosen < len(pages):
            return None
        url, title, text = pages[chosen]
        page = _plain(f"{title} {text}")
        ingredients = clean(answer.get("ingredients_text"), _MAX_LIST)
        if not ingredients or not _stands_in(ingredients, page):
            return None
        if brand and not set(_plain(brand).split()) & set(f"{page} {_plain(url)}".split()):
            return None
        # The model can choose another product of the same brand. Then not one word of the name is on the page.
        named = {word for word in _plain(product).split() if len(word) > 2} - set(_plain(brand or "").split())
        if named and not any(word in page for word in named):
            return None
        if set(_PROMISED.findall(_plain(product))) != set(_PROMISED.findall(_plain(title))):
            return None
        said = answer.get("statements")
        statements = [line for each in (said if isinstance(said, list) else [])[:_MAX_STATEMENTS]
                      if (line := clean(each, _MAX_STATEMENT)) and _stands_in(line, page)]
        return FoundList(ingredients, tuple(statements), WEB_SOURCE, url)


def finder_from_env() -> ListFinder | None:
    """Off unless a key is set."""
    key = (os.environ.get("NUTRISCAN_LISTS_API_KEY") or "").strip()
    if not key:
        return None
    model = (os.environ.get("NUTRISCAN_LISTS_MODEL") or "").strip()
    if not model:
        raise RuntimeError("NUTRISCAN_LISTS_MODEL must name the model when NUTRISCAN_LISTS_API_KEY is set.")
    return ListFinder(*deepseek(key, model), per_day=int(os.environ.get("NUTRISCAN_LISTS_PER_DAY") or DEFAULT_PER_DAY))
