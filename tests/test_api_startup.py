"""The shipped entry point starts on the checked-in data (no fixture): what `uvicorn nutriscan.api.main:app` runs.

Needs data/kurallar/durumlar.csv from #12; until that file is in the repository this test fails on purpose, which keeps
the API from being merged ahead of its data.
"""
import unittest

from fastapi.testclient import TestClient


class StartupTest(unittest.TestCase):
    def test_entry_point_serves_on_checked_in_data(self):
        from nutriscan.api.main import app
        c = TestClient(app)
        self.assertEqual(c.get("/healthz").status_code, 200)
        conditions = c.get("/v1/conditions").json()["conditions"]
        self.assertGreater(len(conditions), 0)
        r = c.post("/v1/analyses", json={"ingredients_text": "İçindekiler: şeker.", "conditions": [conditions[0]["condition_id"]]})
        self.assertEqual(r.status_code, 200)


if __name__ == "__main__":
    unittest.main()
