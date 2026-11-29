"""Semantic candidate search and deterministic acceptance."""
import math
import re
import uuid
from dataclasses import dataclass
from decimal import Decimal
from hashlib import sha1
from typing import Protocol

from .. import config, text
from .lexical import SEMANTIC_METHOD, Dictionary, Match, _read_csv


@dataclass(frozen=True)
class Hit:
    concept_id: str
    alias: str
    score: float


class Embedder(Protocol):
    model: str
    revision: str
    dimension: int

    def embed(self, texts: list[str]) -> list[list[float]]: ...


class VectorIndex(Protocol):
    def search(self, vector: list[float], top_k: int) -> list[Hit]: ...


class SemanticMatcher:
    def __init__(self, dictionary: Dictionary, embedder: Embedder, index: VectorIndex,
                 settings: config.SemanticSettings):
        if not settings.enabled:
            raise ValueError("semantic matching must be enabled")
        if embedder.model != settings.model:
            raise ValueError("embedder model must match semantic.model")
        if embedder.revision != settings.revision:
            raise ValueError("embedder revision must match semantic.revision")
        if settings.tau is None or settings.delta is None:
            raise ValueError("semantic.tau and semantic.delta are required when enabled")
        self.dictionary = dictionary
        self.embedder = embedder
        self.index = index
        self.top_k = settings.top_k
        self.tau = settings.tau
        self.delta = Decimal(str(settings.delta))

    def match(self, norm: str) -> Match:
        try:
            vectors = self.embedder.embed([norm])
            if not vectors or not vectors[0]:
                return Match()
            hits = self.index.search(vectors[0], self.top_k)
        except OSError:
            return Match()
        if not hits or any(not math.isfinite(hit.score) for hit in hits):
            return Match()

        hits = sorted(hits, key=lambda hit: (-hit.score, hit.concept_id, hit.alias))   # ties: same answer every run
        scored_candidates = [
            {"concept_id": hit.concept_id, "alias": hit.alias,
             "score": round(hit.score, config.MATCH_SCORE_DECIMALS)}
            for hit in hits[:config.MAX_REPORTED_CANDIDATES]
        ]
        best = hits[0]
        abstain = Match(method="abstain", scored_candidates=scored_candidates)
        if best.score < self.tau:
            return abstain
        runner_up = next((hit for hit in hits[1:] if hit.concept_id != best.concept_id), None)
        if runner_up is None and len(hits) >= self.top_k:
            runner_up = hits[-1]    # a full page of one concept: an unseen other concept scores at most the last hit
        if runner_up is not None:
            # Compare decimal scores so an exact gap stays equal at the threshold. A tie always abstains, even with
            # delta = 0: otherwise the index's return order would choose the concept.
            gap = Decimal(str(best.score)) - Decimal(str(runner_up.score))
            if gap < self.delta or gap == 0:
                return abstain
        concept = self.dictionary.concepts.get(best.concept_id)
        if concept is None:
            return abstain
        if text.e_code(norm) is not None:
            return abstain          # a printed E-number C4 could not resolve names a substance we do not know (A8)
        if concept.get("tur") == config.SINGLE_SUBSTANCE_CONCEPT_TYPE:
            # Red line 4: a mention binds to one substance only when the label names it, and similarity cannot show
            # that ("sülfit karışımı" is not E220). Single substances are reached by C4 (E-number, alias) or not at
            # all.
            return abstain
        return Match(concept_id=best.concept_id, method=SEMANTIC_METHOD, score=scored_candidates[0]["score"],
                     alias=best.alias, scored_candidates=scored_candidates)


def collection_name(model_short: str, kb_sha8: str) -> str:
    if not re.fullmatch(config.COLLECTION_MODEL_PATTERN, model_short):
        raise ValueError("invalid short model name")
    if not re.fullmatch(config.COLLECTION_SHA8_PATTERN, kb_sha8):
        raise ValueError("invalid knowledge base hash")
    return config.COLLECTION_NAME_FORMAT.format(model=model_short, sha8=kb_sha8)


def point_id(concept_id: str, text: str) -> str:
    digest = sha1(f"{concept_id}|{text}".encode("utf-8")).hexdigest()
    return str(uuid.UUID(hex=digest[:config.UUID_HEX_LENGTH]))


def _reviewed(row) -> bool:
    """K8 step 3: a team alias is active only after two different people reviewed it."""
    first, second = (row.get(key, "").strip().casefold() for key in ("onaylayan_1", "onaylayan_2"))   # as kb validate
    return row["durum"].strip() == config.ACTIVE_ALIAS_STATUS and bool(first) and bool(second) and first != second


def active_alias_rows(data_dir=None) -> list[dict]:
    rows = _read_csv(config.aliases_path(data_dir))
    team_path = config.team_aliases_path(data_dir)
    if team_path.exists():
        rows.extend(row for row in _read_csv(team_path) if _reviewed(row))
    return rows


def alias_points(rows: list[dict], embedder: Embedder, dictionary: Dictionary) -> list[dict]:
    aliases = [text.normalize(row["metin"]) for row in rows]
    vectors = embedder.embed(aliases)
    points = []
    for row, alias, vector in zip(rows, aliases, vectors, strict=True):
        concept_id = row["kavram_id"]
        points.append({
            "id": point_id(concept_id, row["metin"]),
            "vector": vector,
            "payload": {
                "concept_id": concept_id,
                "alias_text": alias,
                "lang": row["dil"],
                "concept_type": dictionary.concepts[concept_id]["tur"],
                "source_id": row["kaynak"],
            },
        })
    return points
