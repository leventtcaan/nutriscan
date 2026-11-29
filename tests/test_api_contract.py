"""Contract test: every API response validates against docs/tasarim/openapi.yaml (OpenAPI 3.1 = JSON Schema 2020-12).

The mobile app generates its types from the same file, so this test is what keeps the two sides in step.
"""
import pathlib
import unittest

import yaml
from jsonschema import Draft202012Validator

from api_fixtures import CONDITIONS_ROWS, client, reviewed_rows

SPEC = yaml.safe_load((pathlib.Path(__file__).resolve().parents[1] / "docs" / "tasarim" / "openapi.yaml").read_text(encoding="utf-8"))


def validator(schema):
    """Validate against `schema`, resolving '#/components/...' references inside the OpenAPI document."""
    return Draft202012Validator({**schema, "components": SPEC["components"]}, format_checker=Draft202012Validator.FORMAT_CHECKER)


def response_schema(path, method, status):
    content = SPEC["paths"][path][method]["responses"][status]
    if "$ref" in content:                                     # '#/components/responses/Problem'
        content = SPEC["components"]["responses"][content["$ref"].split("/")[-1]]
    media = content["content"]
    return next(iter(media.values()))["schema"]


class ContractTest(unittest.TestCase):
    def setUp(self):
        self.c, path = client(reviewed_rows())
        self.addCleanup(path.unlink)

    def assertMatches(self, response, path, method, status):
        self.assertEqual(response.status_code, int(status), response.text)
        errors = sorted(validator(response_schema(path, method, status)).iter_errors(response.json()), key=str)
        self.assertEqual([f"{list(e.absolute_path)}: {e.message}" for e in errors], [])

    def test_analysis_responses(self):
        example = SPEC["paths"]["/v1/analyses"]["post"]["requestBody"]["content"]["application/json"]["example"]
        bodies = [
            example,
            {"ingredients_text": "İçindekiler: renklendirici (E102), şeker, qxzvjwq. Eser miktarda süt içerebilir.",
             "conditions": [r["durum_id"] for r in CONDITIONS_ROWS]},
            {"ingredients_text": "İçindekiler: tuz, su.", "nutrition": {"basis": "per_100ml", "salt_g": 0.4, "sugars_g": None},
             "conditions": ["hipertansiyon", "diyabet"]},
            {"ingredients_text": "12", "conditions": ["laktoz_intoleransi"]},
        ]
        for body in bodies:
            with self.subTest(text=body["ingredients_text"][:30]):
                self.assertMatches(self.c.post("/v1/analyses", json=body), "/v1/analyses", "post", "200")

    def test_request_example_is_valid_against_the_request_schema(self):
        schema = SPEC["paths"]["/v1/analyses"]["post"]["requestBody"]["content"]["application/json"]["schema"]
        example = SPEC["paths"]["/v1/analyses"]["post"]["requestBody"]["content"]["application/json"]["example"]
        self.assertEqual(list(validator(schema).iter_errors(example)), [])

    def test_error_responses(self):
        self.assertMatches(self.c.post("/v1/analyses", json={"ingredients_text": "şeker", "conditions": ["astim"]}),
                           "/v1/analyses", "post", "422")
        big = b'{"ingredients_text": "' + b"a" * 70_000 + b'", "conditions": ["colyak"]}'
        self.assertMatches(self.c.post("/v1/analyses", content=big, headers={"content-type": "application/json"}),
                           "/v1/analyses", "post", "413")

    def test_rate_limited_response(self):
        from fastapi.testclient import TestClient
        from api_fixtures import DICTIONARY, conditions_file
        from nutriscan.api import create_app
        path = conditions_file()
        self.addCleanup(path.unlink)
        c = TestClient(create_app(rules=reviewed_rows(), conditions_path=path, dictionary=DICTIONARY, rate_limit_per_minute=1))
        body = {"ingredients_text": "şeker", "conditions": ["colyak"]}
        c.post("/v1/analyses", json=body)
        self.assertMatches(c.post("/v1/analyses", json=body), "/v1/analyses", "post", "429")

    def test_other_endpoints(self):
        for path in ("/v1/conditions", "/v1/version", "/healthz"):
            with self.subTest(path):
                self.assertMatches(self.c.get(path), path, "get", "200")


if __name__ == "__main__":
    unittest.main()
