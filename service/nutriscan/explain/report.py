"""Measure LLM explanation acceptance and request latency through the API."""
import argparse
import csv
import json
import math
import os
import time
from itertools import batched
from pathlib import Path

from .. import config
from ..api import create_app
from ..api.schemas import MAX_CONDITIONS
from .llm import DEFAULT_EFFORT, AnthropicProvider


def request_body(label, conditions):
    body = {"ingredients_text": label["icindekiler"], "conditions": conditions}
    values = {}
    for field, key in (("sugars_g", "sekerler_g_100"), ("salt_g", "tuz_g_100")):
        if (raw := (label.get(key) or "").strip()):
            values[field] = float(raw.replace(",", "."))
    if values:
        body["nutrition"] = {"basis": "per_100ml" if label.get("sivi") == "evet" else "per_100g", **values}
    return body


def guard_report(provider, labels, conditions, rules=None, conditions_path=None, dictionary=None):
    """Measure API requests and summarize their wall-clock latencies with nearest-rank percentiles."""
    from fastapi.testclient import TestClient

    app = create_app(rules=rules, conditions_path=conditions_path, dictionary=dictionary,
                     llm_provider=provider, rate_limit_per_minute=0)
    latencies = []
    passed = 0
    with TestClient(app) as client:
        for label in labels:
            for some in batched(conditions, MAX_CONDITIONS):
                payload = request_body(label, list(some))
                start = time.perf_counter()
                response = client.post("/v1/analyses", json=payload)
                latencies.append((time.perf_counter() - start) * 1000)
                response.raise_for_status()
                passed += response.json()["explanation"]["generator"] == "llm"

    latencies.sort()
    n = len(latencies)
    return {
        "model": provider.name,
        "n": n,
        "llm_passed": passed,
        "fell_back": n - passed,
        "pass_rate": passed / n if n else 0.0,
        "latency_ms": {
            "p50": latencies[math.ceil(n * 0.50) - 1] if n else 0.0,
            "p90": latencies[math.ceil(n * 0.90) - 1] if n else 0.0,
            "max": latencies[-1] if n else 0.0,
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--labels", type=Path, required=True)
    parser.add_argument("--provider", choices=["anthropic"], required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--effort", default=DEFAULT_EFFORT)
    args = parser.parse_args()

    with args.labels.open(encoding="utf-8") as file:
        labels = [row["label"] for row in json.load(file)]
    conditions_path = config.conditions_path()
    with conditions_path.open(encoding="utf-8", newline="") as file:
        conditions = [row["durum_id"] for row in csv.DictReader(file)]
    provider = AnthropicProvider(model=args.model, effort=args.effort,
                                 api_key=os.environ.get("NUTRISCAN_LLM_API_KEY") or None)
    print(json.dumps(guard_report(provider, labels, conditions, conditions_path=conditions_path), ensure_ascii=False))


if __name__ == "__main__":
    main()
