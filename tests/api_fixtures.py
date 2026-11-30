"""Shared test setup for the API: a controlled conditions file and rule sets (product mode vs reviewed rows)."""
import csv
import pathlib
import tempfile

from fastapi.testclient import TestClient

from nutriscan.api import create_app
from nutriscan.matching import Dictionary
from rule_fixture import fixture_rules

DICTIONARY = Dictionary()
DRAFT_ROWS = fixture_rules()   # fixed test table (tests/fixtures/kurallar.csv), not the product table

# Test data in the contract format of data/kurallar/durumlar.csv (docs/tasarim/04-veri-modeli.md §3.2).
CONDITIONS_ROWS = [
    {"durum_id": "colyak", "ad_tr": "Çölyak", "mesh_id": "", "kapsam_notu_tr": "Gluten, içerebilir uyarısı ve glutensiz beyanı.", "gereken_besin": ""},
    {"durum_id": "diyabet", "ad_tr": "Diyabet", "mesh_id": "", "kapsam_notu_tr": "Şekerler ve şeker beyanı sınırları.", "gereken_besin": "sekerler_g_100"},
    {"durum_id": "kronik_bobrek", "ad_tr": "Kronik böbrek hastalığı", "mesh_id": "", "kapsam_notu_tr": "Sodyum ve fosfat katkıları.", "gereken_besin": "sodyum_g_100"},
    {"durum_id": "hipertansiyon", "ad_tr": "Hipertansiyon", "mesh_id": "", "kapsam_notu_tr": "Sodyum sınırları.", "gereken_besin": "sodyum_g_100"},
    {"durum_id": "laktoz_intoleransi", "ad_tr": "Laktoz intoleransı", "mesh_id": "", "kapsam_notu_tr": "Süt ve laktoz.", "gereken_besin": ""},
    {"durum_id": "fenilketonuri", "ad_tr": "Fenilketonüri", "mesh_id": "", "kapsam_notu_tr": "Aspartam.", "gereken_besin": ""},
    {"durum_id": "sulfit_hassasiyeti", "ad_tr": "Sülfit hassasiyeti", "mesh_id": "", "kapsam_notu_tr": "Sülfit katkıları.", "gereken_besin": ""},
]
REVIEWED = ("colyak", "diyabet", "hipertansiyon", "laktoz_intoleransi")


def conditions_file():
    f = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8", newline="")
    writer = csv.DictWriter(f, fieldnames=list(CONDITIONS_ROWS[0]))
    writer.writeheader()
    writer.writerows(CONDITIONS_ROWS)
    f.close()
    return pathlib.Path(f.name)


def reviewed_rows(conditions=REVIEWED):
    """Today's draft rows for `conditions`, marked as reviewed by two test reviewers; others stay drafts."""
    review = {"durum_satir": "etkin", "kontrol_eden_1": "Test A", "kontrol_eden_2": "Test B", "kontrol_tarihi": "2026-11-28"}
    return [{**r, **review} if r["durum"] in conditions else r for r in DRAFT_ROWS]


def client(rules=None, evidence_rows=None):
    """rules=None → the fixture table as drafts (product mode: no active row). No rate limit: RateLimitTest tests it."""
    path = conditions_file()
    app = create_app(rules=DRAFT_ROWS if rules is None else rules, conditions_path=path, dictionary=DICTIONARY,
                     rate_limit_per_minute=0, evidence_rows=evidence_rows)
    return TestClient(app), path
