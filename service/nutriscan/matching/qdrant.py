"""Qdrant REST adapter for the semantic candidate index."""
import json
import urllib.request
from http.client import HTTPException

from .. import config
from .semantic import Hit


class QdrantIndex:
    def __init__(self, url: str, collection: str, timeout: float, opener=urllib.request.urlopen):
        self.collection_url = f"{url.rstrip('/')}/collections/{collection}"
        self.timeout = timeout
        self.opener = opener

    def _request(self, method: str, path: str = "", body: dict | None = None) -> bytes:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": config.JSON_MEDIA_TYPE} if data is not None else {}
        request = urllib.request.Request(self.collection_url + path, data=data, headers=headers, method=method)
        with self.opener(request, timeout=self.timeout) as response:
            return response.read()

    def search(self, vector: list[float], top_k: int) -> list[Hit]:
        try:
            response = self._request("POST", "/points/query", {"query": vector, "limit": top_k, "with_payload": True,
                                                              # exact: the gap rule needs the true nearest competitor
                                                              "params": {"exact": True}})
            points = json.loads(response)["result"]["points"]
            if not isinstance(points, list):
                raise ValueError("points must be a list")
            hits = []
            for point in points:
                payload = point["payload"]
                concept_id, alias, score = payload["concept_id"], payload["alias_text"], point["score"]
                if not isinstance(concept_id, str) or not isinstance(alias, str) or type(score) not in (int, float):
                    raise ValueError("invalid point fields")
                hits.append(Hit(concept_id, alias, float(score)))
            return hits
        except (HTTPException, ValueError, KeyError, TypeError, OverflowError) as error:
            raise OSError("invalid Qdrant query response") from error

    def create(self, dimension: int) -> None:
        self._request("PUT", body={"vectors": {"size": dimension, "distance": "Cosine"}})

    def upsert(self, points: list[dict]) -> None:
        """Bounded batches: the whole alias table in one body would exceed Qdrant's request size limit."""
        for start in range(0, len(points), config.QDRANT_UPSERT_BATCH):
            self._request("PUT", "/points?wait=true", {"points": points[start:start + config.QDRANT_UPSERT_BATCH]})

    def delete(self) -> None:
        self._request("DELETE")
