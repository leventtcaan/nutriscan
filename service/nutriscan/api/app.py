"""FastAPI application and request boundaries for stateless analysis."""
import csv
import logging
import math
import os
import threading
import time
from collections import Counter, deque
from dataclasses import asdict
from datetime import date
from http import HTTPStatus
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .. import config, kb, pipeline, text
from .. import rules as rule_table
from ..explain import TemplateExplainer, vocabulary
from ..explain.llm import DEFAULT_EFFORT, AnthropicProvider, LlmExplainer, Provider
from ..explain.lists import ListFinder, ListUnavailable, finder_from_env
from ..explain.packs import PackReader, PackUnreadable, reader_from_env
from ..explain.words import WordHelper, WordHelpUnavailable, helper_from_env
from ..matching import UNRECOGNISED_METHODS, Dictionary
from .convert import (
    alternatives_to_api, catalogue_to_api, condition_result_to_api, mentions_to_api, nutrition_field_names, pipeline_nutrition,
    found_list_to_api, products_to_api, read_pack_to_api,
)
from .limits import TextTooComplex, bounded, check_text, client_key
from .schemas import AlternativesRequest, AnalysisRequest, ListsRequest, PacksRequest, Problem, ProductsRequest, WordsRequest
from .settings import SettingsError, load
from .versions import build_versions

_MAX_BODY_BYTES = 65_536
_MAX_BODY_BYTES_AT = {"/v1/packs": 4_000_000}      # photos
_PACKS_PER_MINUTE = 12                              # each one is paid for; a person cannot photograph faster
_LISTS_PER_MINUTE = 20                              # paid for too; every pack held up to the camera may ask one
_DISCLAIMER = "Bu bilgi tıbbi tavsiye değildir; teşhis ya da tedavi amacı taşımaz."
_PROBLEM_MEDIA_TYPE = "application/problem+json"
_PROBLEM_TITLES = {
    404: "Uç nokta bulunamadı",
    405: "Yönteme izin verilmiyor",
    413: "İstek gövdesi çok büyük",
    429: "Çok fazla istek",
    422: "Geçersiz istek",
    500: "Sunucu hatası",
    503: "Şu an kullanılamıyor",
}
_NO_PACK_READING = "Paket okuma şu an kullanılamıyor; analiz çalışmaya devam ediyor."
_NO_LIST_SEARCH = "İçindekileri arama şu an kullanılamıyor; analiz çalışmaya devam ediyor."
_NO_PRODUCT_DATA = "Benzer ürün önerisi şu an kullanılamıyor; analiz çalışmaya devam ediyor."
_NO_PRODUCT_LOOKUP = "Ürün tanıma şu an kullanılamıyor; analiz çalışmaya devam ediyor."
_NO_WORD_HELP = "Kelime açıklaması şu an kullanılamıyor; analiz çalışmaya devam ediyor."
_SERVER_ERROR = "İstek işlenirken bir sunucu hatası oluştu."
_TOO_COMPLEX = "Metin bir içindekiler listesi olarak okunamayacak kadar uzun ya da karmaşık. Yalnız içindekiler bölümünü gönderin."
_log = logging.getLogger("nutriscan.api")

_VALIDATION_MESSAGES = {
    "bool_type": "Bir mantıksal değer olmalıdır.",
    "duplicate_conditions": "Durum kimlikleri tekrarlanamaz.",
    "extra_forbidden": "Ek alanlara izin verilmiyor.",
    "finite_number": "Sonlu bir sayı olmalıdır.",
    "float_type": "Bir sayı olmalıdır.",
    "greater_than_equal": "Değer alt sınırın altında.",
    "json_invalid": "Geçersiz JSON.",
    "less_than_equal": "Değer üst sınırın üzerinde.",
    "list_type": "Bir liste olmalıdır.",
    "literal_error": "İzin verilen değerlerden biri olmalıdır.",
    "missing": "Alan zorunludur.",
    "model_attributes_type": "Bir JSON nesnesi olmalıdır.",
    "model_type": "Bir JSON nesnesi olmalıdır.",
    "string_pattern_mismatch": "Yalnızca küçük ASCII harfler ve alt çizgi kullanılabilir.",
    "one_of": "Barkod ve ön yüz yazısından yalnız biri gönderilmelidir.",
    "string_too_long": "Metin en fazla {max_length} karakter olabilir.",
    "string_too_short": "Metin en az {min_length} karakter içermelidir.",
    "string_type": "Bir metin olmalıdır.",
    "string_unicode": "Geçerli bir Unicode metni olmalıdır.",
    "too_long": "En fazla {max_length} öğe gönderilebilir.",
    "jpeg": "base64 ile yazılmış bir JPEG fotoğrafı olmalıdır.",
    "product_name": "Harf içeren bir ürün adı olmalıdır.",
    "word_list": "En az 1, en çok 8 kelime; her biri en çok 60 karakter ve harf içermelidir.",
    "too_short": "En az {min_length} öğe gereklidir.",
}
_PATTERN_MESSAGES = {"barcode": "8-14 rakam olmalıdır.", "category": "Kaynağın kategori kimliği olmalıdır (en:biscuits gibi)."}


def _body_limit(path):
    return _MAX_BODY_BYTES_AT.get(path, _MAX_BODY_BYTES)


def _too_large(path):
    return f"İstek gövdesi {_body_limit(path):,} baytı aşamaz.".replace(",", ".")


def _problem(status, detail, headers=None):
    title = _PROBLEM_TITLES.get(status, HTTPStatus(status).phrase)
    return JSONResponse(
        {"type": "about:blank", "title": title, "status": status, "detail": detail},
        status_code=status, media_type=_PROBLEM_MEDIA_TYPE, headers=headers,
    )


class _RequestBoundary:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        size, most = 0, _body_limit(scope["path"])
        started = False

        async def receive_limited() -> Message:
            nonlocal size
            message = await receive()
            if message["type"] == "http.request":
                size += len(message.get("body", b""))
                if size > most:
                    raise HTTPException(413)
            return message

        async def send_tracked(message: Message):
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            length = Headers(scope=scope).get("content-length", "").strip().lstrip("0")
            if length.isascii() and length.isdecimal() and (
                len(length) > len(str(most)) or int(length) > most
            ):
                return await _problem(413, _too_large(scope["path"]))(scope, receive, send_tracked)
            await self.app(scope, receive_limited, send_tracked)
        except Exception as exc:
            # Keep internal exceptions out of both the response and the ASGI server's error log: a traceback can carry
            # label text (K1). Only the exception type is logged.
            _log.error("unhandled error: %s", type(exc).__name__)
            if started:
                raise RuntimeError("Response interrupted") from None
            await _problem(500, _SERVER_ERROR)(scope, receive, send)


class _AnalysisQuota:
    """Counts the costly requests before the body is read or validated, so an exhausted client costs no parsing. Each has
    its own limiter: looking for products never uses up the analyses."""

    def __init__(self, app: ASGIApp, limiters):
        self.app, self.limiters = app, limiters

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        limiter = self.limiters.get((scope["method"], scope["path"])) if scope["type"] == "http" else None
        if limiter is not None:
            client = (scope.get("client") or ("unknown", 0))[0]
            wait = limiter.retry_after(client_key(client))
            if wait is not None:
                detail = f"Dakikada en fazla {limiter.per_minute} istek; {wait} saniye sonra yeniden deneyin."
                return await _problem(429, detail, headers={"Retry-After": str(wait)})(scope, receive, send)
        await self.app(scope, receive, send)


async def _validation_problem(_request: Request, exc: RequestValidationError):
    details = []
    for error in exc.errors():
        kind = error["type"]
        location = error["loc"]
        if kind == "extra_forbidden":
            location = location[:-1]  # The extra field's name belongs to the request body.
        field = ".".join(map(str, location))
        message = _VALIDATION_MESSAGES.get(kind, "Geçersiz değer.")
        if kind == "string_pattern_mismatch":
            message = _PATTERN_MESSAGES.get(location[-1], message)
        limits = {name: f"{value:,}".replace(",", ".") for name, value in error.get("ctx", {}).items() if isinstance(value, int)}
        message = message.format(**limits)
        details.append(f"{field} · {message}")
    return _problem(422, " ".join(details))


async def _http_problem(request: Request, exc: HTTPException):
    if exc.status_code == 400:
        return _problem(422, "body · Geçersiz JSON.")
    detail = {413: _too_large(request.url.path), 500: _SERVER_ERROR}.get(exc.status_code, "İstek işlenemedi.")
    return _problem(exc.status_code, detail, headers=exc.headers)


class _RateLimiter:
    """Sliding one-minute window per client address (03 §3.2). In memory: one process, local and demo use only.
    0 disables the limit."""

    WINDOW = 60

    def __init__(self, per_minute, clock=time.monotonic):
        if per_minute < 0:
            raise ValueError("rate limit per minute must be >= 0 (0 disables it)")
        self.per_minute, self.clock = per_minute, clock
        self._hits, self._lock = {}, threading.Lock()
        self._next_sweep = None

    def retry_after(self, client):
        """None if the request may go ahead (and is counted); otherwise seconds until the window frees a slot."""
        if not self.per_minute:
            return None
        with self._lock:
            now = self.clock()                                # read inside the lock so each deque stays ordered
            self._sweep(now)
            hits = self._hits.setdefault(client, deque())
            while hits and now - hits[0] >= self.WINDOW:
                hits.popleft()
            if len(hits) >= self.per_minute:
                return max(1, math.ceil(self.WINDOW - (now - hits[0])))
            hits.append(now)
            return None

    def _sweep(self, now):
        """At most once per window, forget clients whose newest request is older than the window (bounded memory)."""
        if self._next_sweep is not None and now < self._next_sweep:
            return
        self._next_sweep = now + self.WINDOW
        for key in [k for k, v in self._hits.items() if not v or now - v[-1] >= self.WINDOW]:
            del self._hits[key]


def _llm_provider_from_env():
    if os.environ.get("NUTRISCAN_LLM_PROVIDER") == "anthropic":
        if not (os.environ.get("NUTRISCAN_LLM_DATA_AGREEMENT") or "").strip():
            raise RuntimeError("NUTRISCAN_LLM_DATA_AGREEMENT must name the provider's no-retention agreement "
                               "(e.g. 'zdr: <reference>') before the LLM provider is enabled.")
        model = (os.environ.get("NUTRISCAN_LLM_MODEL") or "").strip()
        if not model:   # NFR-9: the deployment names the model; no model name is fixed in code (Ö-08 open)
            raise RuntimeError("NUTRISCAN_LLM_MODEL must name the model before the LLM provider is enabled.")
        return AnthropicProvider(
            model=model,
            effort=os.environ.get("NUTRISCAN_LLM_EFFORT", DEFAULT_EFFORT),
            api_key=os.environ.get("NUTRISCAN_LLM_API_KEY") or None,
        )
    return None


def _catalog_from_env():
    """The product database is optional and off unless its address is set (Ö-16)."""
    if not (dsn := os.environ.get("NUTRISCAN_PRODUCTS_DSN", "").strip()):
        return None
    try:
        from ..products.alternatives import ProductCatalog
    except ImportError:
        raise RuntimeError("NUTRISCAN_PRODUCTS_DSN needs the products extra: pip install -e 'service[products]'") from None
    catalog = ProductCatalog(dsn)
    catalog.warm()
    return catalog


def _pack_store_from_env():
    """Where read packages are kept: its own account, because the one that answers questions can only read."""
    if not (dsn := os.environ.get("NUTRISCAN_PACKS_DSN", "").strip()):
        return None
    try:
        from ..products.packs import PackStore
    except ImportError:
        raise RuntimeError("NUTRISCAN_PACKS_DSN needs the products extra: pip install -e 'service[products]'") from None
    return PackStore(dsn)


def _load_conditions(path, all_rows, active_rows):
    active_ids = {id(row) for row in active_rows}
    draft_counts = Counter(row["durum"] for row in all_rows          # pending review; retired rows are not drafts
                           if id(row) not in active_ids and (row.get("durum_satir") or "").strip() != "emekli")
    active_counts = Counter(row["durum"] for row in active_rows)
    with open(path, encoding="utf-8", newline="") as file:
        conditions = {}
        for row in csv.DictReader(file):
            condition_id = row["durum_id"]
            active_count = active_counts[condition_id]
            conditions[condition_id] = {
                "condition_id": condition_id,
                "name_tr": row["ad_tr"],
                "active_rules": active_count,
                "draft_rules": draft_counts[condition_id],
                "coverage_note_tr": row["kapsam_notu_tr"],
                "required_nutrition": nutrition_field_names(row["gereken_besin"].split("|")),
            }
    return conditions


def create_app(rules=None, conditions_path=None, dictionary=None, rate_limit_per_minute=None,
               llm_provider: Provider | None = None, disclaimer: str = _DISCLAIMER, catalog=None,
               word_helper: WordHelper | None = None, pack_reader: PackReader | None = None, pack_store=None,
               list_finder: ListFinder | None = None) -> FastAPI:
    settings = load()
    if settings.is_server and (rules is not None or conditions_path is not None):
        # The demo passes draft rows as if they were reviewed. On a server only the validated product table counts.
        raise SettingsError(f"'{settings.environment}' does not accept rules or conditions from the caller")
    if rules is None:
        report = kb.validate(config.data_dir())
        if report.errors:
            errors = ", ".join(f"{issue.code} {issue.path}:{issue.row or '-'}" for issue in report.errors)
            raise RuntimeError(f"Bilgi tabanı doğrulanamadı: {errors}")
        all_rows = rule_table.load_rules(include_drafts=True)
    else:
        all_rows = [dict(row) for row in rules]
    active_rows = rule_table.active_rules(all_rows)
    rows_by_id = {row["kural_id"]: row for row in active_rows}
    conditions = _load_conditions(config.conditions_path() if conditions_path is None else conditions_path,
                                  all_rows, active_rows)
    text.reload_patterns()          # this app's language patterns are the ones on disk now, matching versions.kb
    text.load_patterns()
    if dictionary is None:
        dictionary = Dictionary(include_drafts=not settings.is_server)
    elif settings.is_server and dictionary.include_drafts:
        raise SettingsError(f"'{settings.environment}' does not accept a dictionary with unreviewed rows")
    condition_names = {condition_id: condition["name_tr"] for condition_id, condition in conditions.items()}
    terms = vocabulary(dictionary)
    template_explainer = TemplateExplainer(condition_names, vocabulary=terms)
    if llm_provider is None:
        llm_provider = _llm_provider_from_env()
    explainer = template_explainer
    if llm_provider is not None:
        explainer = LlmExplainer(llm_provider, template_explainer, condition_names,
                                 settings=template_explainer.settings, vocabulary=terms)
    versions = build_versions(active_rows, llm_provider, drafts=dictionary.include_drafts)
    catalog = _catalog_from_env() if catalog is None else catalog
    word_helper = helper_from_env() if word_helper is None else word_helper
    pack_reader = reader_from_env() if pack_reader is None else pack_reader
    list_finder = finder_from_env() if list_finder is None else list_finder
    pack_store = _pack_store_from_env() if pack_store is None else pack_store
    per_minute = settings.rate_limit_per_minute if rate_limit_per_minute is None else rate_limit_per_minute
    limiters = {("POST", path): _RateLimiter(per_minute) for path in ("/v1/analyses", "/v1/alternatives", "/v1/products", "/v1/words")}
    limiters["GET", "/v1/catalogue"] = _RateLimiter(per_minute)      # the largest answer of all
    limiters["POST", "/v1/packs"] = _RateLimiter(min(per_minute, _PACKS_PER_MINUTE))
    limiters["POST", "/v1/lists"] = _RateLimiter(min(per_minute, _LISTS_PER_MINUTE))

    app = FastAPI(title="NutriScan Analiz Servisi", version=versions["service"],
                  **({"docs_url": None, "redoc_url": None, "openapi_url": None} if settings.is_server else {}))
    app.add_middleware(GZipMiddleware, minimum_size=10_000)          # only the catalogue is that large
    app.add_middleware(_RequestBoundary)
    app.add_middleware(_AnalysisQuota, limiters=limiters)            # added last = runs first
    app.add_exception_handler(RequestValidationError, _validation_problem)
    app.add_exception_handler(HTTPException, _http_problem)

    @app.post("/v1/analyses", operation_id="createAnalysis", responses={
        status: {"description": _PROBLEM_TITLES[status], "content": {_PROBLEM_MEDIA_TYPE: {
            "schema": Problem.model_json_schema(),
        }}} for status in (413, 422, 429, 500)
    })
    def create_analysis(payload: AnalysisRequest):
        for index, condition_id in enumerate(payload.conditions):
            if condition_id not in conditions:
                return _problem(422, f"body.conditions.{index} · Bilinmeyen durum kimliği.")

        nutrition, liquid = pipeline_nutrition(payload.nutrition)
        try:
            check_text(payload.ingredients_text)
            analysis = pipeline.analyze(payload.ingredients_text, nutrition, liquid, payload.conditions,
                                        dictionary=bounded(dictionary), rules=active_rows)
        except (TextTooComplex, RecursionError):               # RecursionError: brackets or colons nested without end
            return _problem(422, _TOO_COMPLEX)
        mentions, mention_ids_by_position = mentions_to_api(analysis, dictionary)
        unknown_mentions = [mention["id"] for mention in mentions
                            if mention["match"]["method"] in UNRECOGNISED_METHODS     # same set as the engine's D3 and D11
                            or (mention["match"]["method"] == "fuzzy" and mention["match"]["score"] < 1)]
        results = [condition_result_to_api(conditions[condition_id], analysis.results[condition_id],
                                           rows_by_id, unknown_mentions, mention_ids_by_position,
                                           rule_table.open_questions(dictionary, analysis, condition_id, active_rows))
                   for condition_id in payload.conditions]
        selected_explainer = explainer if payload.explain else template_explainer
        return {
            "request_id": str(uuid4()),
            "versions": versions,
            "mentions": mentions,
            "results": results,
            "explanation": asdict(selected_explainer.explain(results, mentions=mentions)),
            "disclaimer": disclaimer,
        }

    @app.post("/v1/alternatives", operation_id="findAlternatives")
    def find_alternatives(payload: AlternativesRequest):
        for index, condition_id in enumerate(payload.conditions):
            if condition_id not in conditions:
                return _problem(422, f"body.conditions.{index} · Bilinmeyen durum kimliği.")
        if catalog is None:
            return _problem(503, _NO_PRODUCT_DATA)
        from ..products.alternatives import Unavailable, can_screen
        try:
            found = catalog.find(payload.category, payload.conditions, dictionary, active_rows)
        except Unavailable:
            return _problem(503, _NO_PRODUCT_DATA)
        unscreened = [condition_id for condition_id in payload.conditions if not can_screen(condition_id, active_rows)]
        return {"versions": versions, "category": payload.category, **alternatives_to_api(found, condition_names),
                "unscreened_conditions": unscreened, "disclaimer": disclaimer}

    @app.post("/v1/products", operation_id="identifyProduct")
    def identify_product(payload: ProductsRequest):
        if catalog is None:
            return _problem(503, _NO_PRODUCT_LOOKUP)
        from ..products.alternatives import Unavailable
        try:
            return products_to_api(catalog.identify(payload.barcode, payload.front_text), dictionary)
        except Unavailable:
            return _problem(503, _NO_PRODUCT_LOOKUP)

    @app.get("/v1/catalogue", operation_id="getCatalogue")
    def get_catalogue():
        if catalog is None:
            return _problem(503, _NO_PRODUCT_LOOKUP)
        from ..products.alternatives import Unavailable
        try:
            return catalogue_to_api(catalog.listed())
        except Unavailable:
            return _problem(503, _NO_PRODUCT_LOOKUP)

    @app.post("/v1/packs", operation_id="readPack")
    def read_pack(payload: PacksRequest):
        if pack_reader is None:
            return _problem(503, _NO_PACK_READING)
        try:
            pack = pack_reader.read(payload.photos)
        except PackUnreadable:
            return _problem(503, _NO_PACK_READING)
        if pack and payload.barcode and pack_store is not None:
            try:
                pack_store.save(payload.barcode, pack)
            except Exception as exc:                          # the person in front of the shelf still gets the answer
                _log.warning("pack not kept: %s", type(exc).__name__)
        return {"product": pack and read_pack_to_api(pack, payload.barcode, date.today(), dictionary)}

    @app.post("/v1/lists", operation_id="findList")
    def find_list(payload: ListsRequest):
        if list_finder is None:
            return _problem(503, _NO_LIST_SEARCH)
        try:
            found = list_finder.find(payload.name, payload.brand)
        except ListUnavailable:
            return _problem(503, _NO_LIST_SEARCH)
        return {"product": found and found_list_to_api(found, payload.name, payload.brand, date.today(), dictionary)}

    @app.post("/v1/words", operation_id="explainWords")
    def explain_words(payload: WordsRequest):
        if word_helper is None:
            return _problem(503, _NO_WORD_HELP)
        try:
            return {"words": word_helper.explain(payload.words)}
        except WordHelpUnavailable:
            return _problem(503, _NO_WORD_HELP)

    @app.get("/v1/conditions", operation_id="listConditions")
    def list_conditions():
        return {"versions": versions, "conditions": list(conditions.values())}

    @app.get("/v1/version", operation_id="getVersion")
    def get_version():
        return versions

    @app.get("/healthz", operation_id="health")
    def health():
        """Alive: if this fails, restart the process."""
        llm_status = explainer.status if llm_provider is not None else "disabled"
        products_status = "disabled" if catalog is None else catalog.status
        return {"status": "ok", "environment": settings.environment,
                "dependencies": {"postgresql": products_status, "qdrant": "disabled", "llm": llm_status}}

    @app.get("/readyz", include_in_schema=False)
    def ready():
        """Ready: can it answer a real question now? If not, send people elsewhere but do not restart it. For the
        deployment script, not for the app, so it is not in openapi.yaml."""
        try:
            first = next(iter(conditions))
            ok = first in pipeline.analyze("şeker", {}, False, [first], dictionary=dictionary, rules=active_rows).results
        except Exception as exc:
            _log.error("not ready: %s", type(exc).__name__)
            ok = False
        return JSONResponse({"status": "ready" if ok else "not_ready", "environment": settings.environment},
                            status_code=200 if ok else 503)

    return app
