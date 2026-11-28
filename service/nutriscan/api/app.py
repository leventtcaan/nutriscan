"""FastAPI application and request boundaries for stateless analysis."""
import csv
import logging
from collections import Counter
from http import HTTPStatus
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .. import config, kb, pipeline
from .. import rules as rule_table
from ..matching import Dictionary
from .convert import condition_result_to_api, mentions_to_api, nutrition_field_names, pipeline_nutrition
from .schemas import AnalysisRequest, Problem
from .versions import build_versions

_MAX_BODY_BYTES = 65_536
_DISCLAIMER = "Bu bilgi tıbbi tavsiye değildir; teşhis ya da tedavi amacı taşımaz."
_PROBLEM_MEDIA_TYPE = "application/problem+json"
_PROBLEM_TITLES = {
    404: "Uç nokta bulunamadı",
    405: "Yönteme izin verilmiyor",
    413: "İstek gövdesi çok büyük",
    422: "Geçersiz istek",
    500: "Sunucu hatası",
}
_BODY_TOO_LARGE = "İstek gövdesi 65.536 baytı aşamaz."
_SERVER_ERROR = "İstek işlenirken bir sunucu hatası oluştu."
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
    "string_too_long": "Metin en fazla 8.000 karakter olabilir.",
    "string_too_short": "Metin en az bir karakter içermelidir.",
    "string_type": "Bir metin olmalıdır.",
    "string_unicode": "Geçerli bir Unicode metni olmalıdır.",
    "too_long": "En fazla 10 durum seçilebilir.",
    "too_short": "En az bir durum seçilmelidir.",
}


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

        size = 0
        started = False

        async def receive_limited() -> Message:
            nonlocal size
            message = await receive()
            if message["type"] == "http.request":
                size += len(message.get("body", b""))
                if size > _MAX_BODY_BYTES:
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
                len(length) > len(str(_MAX_BODY_BYTES)) or int(length) > _MAX_BODY_BYTES
            ):
                return await _problem(413, _BODY_TOO_LARGE)(scope, receive, send_tracked)
            await self.app(scope, receive_limited, send_tracked)
        except Exception as exc:
            # Keep internal exceptions out of both the response and the ASGI server's error log: a traceback can carry
            # label text (K1). Only the exception type is logged.
            _log.error("unhandled error: %s", type(exc).__name__)
            if started:
                raise RuntimeError("Response interrupted") from None
            await _problem(500, _SERVER_ERROR)(scope, receive, send)


async def _validation_problem(_request: Request, exc: RequestValidationError):
    details = []
    for error in exc.errors():
        kind = error["type"]
        location = error["loc"]
        if kind == "extra_forbidden":
            location = location[:-1]  # The extra field's name belongs to the request body.
        field = ".".join(map(str, location))
        message = _VALIDATION_MESSAGES.get(kind, "Geçersiz değer.")
        details.append(f"{field} · {message}")
    return _problem(422, " ".join(details))


async def _http_problem(_request: Request, exc: HTTPException):
    if exc.status_code == 400:
        return _problem(422, "body · Geçersiz JSON.")
    detail = {413: _BODY_TOO_LARGE, 500: _SERVER_ERROR}.get(exc.status_code, "İstek işlenemedi.")
    return _problem(exc.status_code, detail, headers=exc.headers)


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


def create_app(rules=None, conditions_path=None, dictionary=None) -> FastAPI:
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
    dictionary = Dictionary() if dictionary is None else dictionary
    versions = build_versions(active_rows)

    app = FastAPI(title="NutriScan Analiz Servisi", version=versions["service"])
    app.add_middleware(_RequestBoundary)
    app.add_exception_handler(RequestValidationError, _validation_problem)
    app.add_exception_handler(HTTPException, _http_problem)

    @app.post("/v1/analyses", operation_id="createAnalysis", responses={
        status: {"description": _PROBLEM_TITLES[status], "content": {_PROBLEM_MEDIA_TYPE: {
            "schema": Problem.model_json_schema(),
        }}} for status in (413, 422, 500)
    })
    def create_analysis(payload: AnalysisRequest):
        for index, condition_id in enumerate(payload.conditions):
            if condition_id not in conditions:
                return _problem(422, f"body.conditions.{index} · Bilinmeyen durum kimliği.")

        nutrition, liquid = pipeline_nutrition(payload.nutrition)
        analysis = pipeline.analyze(payload.ingredients_text, nutrition, liquid, payload.conditions,
                                    dictionary=dictionary, rules=active_rows)
        mentions = mentions_to_api(analysis, dictionary)
        unknown_mentions = [mention["id"] for mention in mentions
                            if mention["kind"] == "ingredient" and mention["match"]["method"] == "unknown"]
        return {
            "request_id": str(uuid4()),
            "versions": versions,
            "mentions": mentions,
            "results": [condition_result_to_api(conditions[condition_id], analysis.results[condition_id],
                                                rows_by_id, unknown_mentions)
                        for condition_id in payload.conditions],
            "disclaimer": _DISCLAIMER,
        }

    @app.get("/v1/conditions", operation_id="listConditions")
    def list_conditions():
        return {"versions": versions, "conditions": list(conditions.values())}

    @app.get("/v1/version", operation_id="getVersion")
    def get_version():
        return versions

    @app.get("/healthz", operation_id="health")
    def health():
        return {"status": "ok", "dependencies": {"postgresql": "disabled", "qdrant": "disabled", "llm": "disabled"}}

    return app
