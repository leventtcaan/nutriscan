"""Checks the rule data tables and their review constraints."""
import csv
import math
import unittest
from pathlib import Path

from nutriscan.codes import outcome_to_api, rule_type_to_api, source_kind_to_api


DATA = Path(__file__).resolve().parents[1] / "data"
RULE_FIELDS = (
    "kural_id", "durum", "kural_turu", "hedef", "muaf", "bantlar", "bagimlilik",
    "sonuc", "aciklama_tr", "kaynak_id", "kaynak_bolum", "kaynak_turu", "surum",
    "durum_satir", "yazan", "kontrol_eden_1", "kontrol_eden_2", "kontrol_tarihi", "not",
)
SOURCE_FIELDS = (
    "kaynak_id", "baslik", "url", "surum_tarihi", "lisans", "lisans_durumu",
    "alinan_alanlar", "tur", "kontrol_eden",
)
RULE_REVISIONS = {
    "CEL-01": {
        "hedef": "en:gluten|en:wheat|en:rye|en:barley|en:spelt|en:khorasan-wheat|en:triticale",
        "muaf": "en:wheat-glucose-syrup|en:wheat-dextrose|en:wheat-maltodextrin",
        "aciklama_tr": "Etikette gluten içeren tahıl veya türevi açıkça eşleşti; ölçülmüş gluten miktarı değildir",
    },
    "CEL-02": {
        "hedef": "en:gluten|en:wheat|en:rye|en:barley|en:oat|en:spelt|en:khorasan-wheat|en:triticale",
        "aciklama_tr": "Gluten içeren tahıl için iz/eser miktar veya içerebilir uyarısı var; bu ölçülmüş gluten miktarı değildir",
    },
    "CEL-03": {
        "aciklama_tr": "Etikette geçerli glutensiz beyanı var; yasal koşul son üründe en fazla 20 mg/kg gluten olmasıdır",
        "bagimlilik": "CEL-01|CEL-02|CEL-05|CEL-06",
    },
    "CEL-04": {
        "sonuc": "Doğrulanamadı",
        "aciklama_tr": "Etiket verisi gluten durumunu doğrulamaya yetmiyor; beyan yokluğu gluten bulunduğunu da bulunmadığını da kanıtlamaz",
        "bagimlilik": "CEL-01|CEL-02|CEL-05|CEL-06",
    },
    "DM-01": {
        "kural_turu": "varsayilan",
        "hedef": "",
        "sonuc": "Doğrulanamadı",
        "aciklama_tr": "Etiketteki karbonhidrat veya şeker miktarı, kişisel beslenme hedefi, porsiyon ve hekim/diyetisyen planı olmadan ürünün kişi için uygunluğunu belirlemez.",
        "kaynak_id": "ada-2026",
        "bagimlilik": "DM-02|DM-03|DM-04",
    },
    "DM-02": {
        "hedef": "karbonhidrat_g_100",
        "aciklama_tr": "Karbonhidrat miktarı yoksa etikete dayalı besin değerlendirmesi eksiktir; ürünün kişiye uygunluğu doğrulanamaz",
        "kaynak_id": "ada-2026",
    },
    "CKD-01": {
        "kural_turu": "varsayilan",
        "hedef": "",
        "bantlar": "",
        "bagimlilik": "CKD-03|CKD-04",
        "sonuc": "Doğrulanamadı",
        "aciklama_tr": "Etiketteki sodyum değeri yalnız ürün içeriğini gösterir; günlük alım, tüketilen porsiyon ve kişiye özgü böbrek planı bilinmeden ürün uygunluğu belirlenemez.",
        "kaynak_id": "kdigo-2024",
    },
    "CKD-02": {
        "sonuc": "Doğrulanamadı",
        "aciklama_tr": "Fosfat katkısı saptandı; etikette fosfor miktarı ve kişinin kan fosfatı/kişisel hedefi bulunmadığı için bu ürünün uygunluğu doğrulanamaz.",
        "kaynak_id": "kdigo-ckd-mbd-2017",
    },
    "CKD-03": {
        "aciklama_tr": "Sodyum bilgisi yoksa ürünün sodyum içeriği doğrulanamaz; kişisel günlük hedefle karşılaştırma yapılamaz.",
    },
    "HT-01": {
        "kural_turu": "varsayilan",
        "hedef": "",
        "bantlar": "",
        "bagimlilik": "HT-02|HT-03",
        "sonuc": "Doğrulanamadı",
        "aciklama_tr": "Etiketteki sodyum miktarı ürün içeriğini gösterir; tüketilen porsiyon ve kişinin günlük hedefi olmadan hipertansiyon açısından ürün uygunluğu belirlenemez.",
        "kaynak_id": "who-sodyum-2012",
    },
    "HT-02": {
        "aciklama_tr": "Sodyum bilgisi yoksa ürün miktarı ve kişinin günlük hedefi karşılaştırılamaz.",
    },
    "LAK-01": {
        "hedef": "en:lactose|en:milk|en:milk-powder|en:whey|en:cream|en:yogurt|en:butter|en:cheese|en:casein|en:kefir|en:ice-cream",
        "aciklama_tr": "Laktoz veya olası süt/laktoz kaynağı eşleşti; laktoz miktarı etiketten belirlenemez ve tolerans kişiye, doza ve tüketim bağlamına göre değişir.",
        "kaynak_id": "efsa-laktoz-2010",
    },
    "LAK-02": {
        "sonuc": "Doğrulanamadı",
        "aciklama_tr": "Eşleşen laktoz kaynağı saptanmaması üründe laktoz olmadığını veya kişinin tolere edeceğini doğrulamaz.",
        "bagimlilik": "LAK-01",
    },
    "PKU-01": {
        "sonuc": "Doğrulanamadı",
        "aciklama_tr": "Aspartam fenilalanin kaynağıdır; etiketteki varlık bilgisi miktarı ve kişinin fenilalanin planına uygunluğu göstermez.",
        "kaynak_id": "acmg-pku-2023",
    },
    "PKU-02": {
        "aciklama_tr": "Aspartam eşleşmemesi toplam fenilalanin yükünü göstermez; doğal proteinlerden gelen miktar ve kişisel tolerans etiketten hesaplanamaz.",
        "kaynak_id": "acmg-pku-2023",
    },
    "SUL-01": {
        "hedef": "E220|E221|E222|E223|E224|E225|E226|E227|E228|en:sulfite",
        "sonuc": "Dikkat",
        "aciklama_tr": "Sülfit kaynağı etikette eşleşti; gerçek miktar ve kişisel hassasiyet eşiği bilinmediğinden bu uyarı ürün uygunluğunu tek başına belirlemez.",
    },
    "SUL-02": {
        "sonuc": "Doğrulanamadı",
        "aciklama_tr": "Etikette sülfit beyanı bulunmaması ürünün sülfit içermediğini veya hassas kişi için uygun olduğunu doğrulamaz.",
        "kaynak_id": "efsa-sulphite-2014",
        "bagimlilik": "SUL-01",
    },
}
DEPENDENCIES = {
    "CEL-03": "CEL-01",
    "CEL-04": "CEL-01|CEL-02",
    "PKU-02": "PKU-01",
    "SUL-02": "SUL-01",
    "LAK-02": "LAK-01",
}


def read_rows(path):
    with (DATA / path).open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        rows = list(reader)

    if not reader.fieldnames or len(reader.fieldnames) != len(set(reader.fieldnames)):
        raise AssertionError(f"{path}: header is empty or contains duplicate columns")

    for line_number, row in enumerate(rows, start=2):
        if None in row or any(value is None for value in row.values()):
            raise AssertionError(f"{path}:{line_number}: row does not match its header width")
    return rows


class RuleDataTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rules = read_rows("kurallar/kurallar.csv")
        cls.conditions = read_rows("kurallar/durumlar.csv")
        cls.old_rules = {
            row["kural_id"]: row
            for row in read_rows("kurallar/kurallar_v0.csv")
        }

    def test_current_rule_table_schema_and_approval(self):
        self.assertEqual(tuple(self.rules[0]), RULE_FIELDS)
        self.assertTrue(self.rules)
        rule_ids = [row["kural_id"] for row in self.rules]
        self.assertEqual(len(rule_ids), len(set(rule_ids)))
        for row in self.rules:
            with self.subTest(rule=row["kural_id"]):
                self.assertIn(row["durum_satir"], {"taslak", "etkin", "emekli"})
                self.assertGreater(int(row["surum"]), 0)
                self.assertTrue(row["yazan"])
                self.assertTrue(row["kaynak_id"])
                rule_type_to_api(row["kural_turu"])
                source_kind_to_api(row["kaynak_turu"])
                if row["kural_turu"] == "miktar":
                    self.assertEqual(row["sonuc"], "")
                else:
                    outcome_to_api(row["sonuc"])
                    self.assertEqual(row["bantlar"], "")
                if row["durum_satir"] == "etkin":
                    reviewer_1 = row["kontrol_eden_1"]
                    reviewer_2 = row["kontrol_eden_2"]
                    self.assertTrue(reviewer_1)
                    self.assertTrue(reviewer_2)
                    self.assertNotEqual(reviewer_1, reviewer_2)
                    self.assertNotEqual(reviewer_1, row["yazan"])
                    self.assertNotEqual(reviewer_2, row["yazan"])
                    self.assertTrue(row["kontrol_tarihi"])

    def test_source_inventory_covers_rules_and_records_licenses(self):
        sources = read_rows("kaynaklar.csv")
        self.assertEqual(tuple(sources[0]), SOURCE_FIELDS)

        source_ids = {row["kaynak_id"] for row in sources}
        self.assertEqual(len(source_ids), len(sources))
        self.assertLessEqual({row["kaynak_id"] for row in self.rules}, source_ids)

        for row in sources:
            with self.subTest(source=row["kaynak_id"]):
                self.assertTrue(row["lisans"].strip())
                self.assertNotRegex(row["lisans"], r"\[\s*\.\.\s*\]")
                self.assertIn(row["lisans_durumu"], {"dogrulandi", "arastirma_kullanimi"})

    def test_legacy_rule_details_are_retained(self):
        migrated_rules = {row["kural_id"]: row for row in self.rules}
        self.assertTrue(set(self.old_rules).issubset(migrated_rules))
        for rule_id, old in self.old_rules.items():
            with self.subTest(rule=rule_id):
                if rule_id in RULE_REVISIONS:
                    # Reauthored rules use updated evidence; the full legacy row remains in kurallar_v0.csv.
                    continue
                note = migrated_rules[rule_id]["not"]
                self.assertIn(old["kaynak"], note)
                self.assertIn(old["dogrulama"], note)
                if old["parametre"]:
                    self.assertIn(old["parametre"], note)

    def test_conditions_and_concepts(self):
        self.assertEqual(
            tuple(self.conditions[0]),
            ("durum_id", "ad_tr", "mesh_id", "kapsam_notu_tr", "gereken_besin"),
        )
        condition_ids = {row["durum_id"] for row in self.conditions}
        self.assertEqual(len(condition_ids), len(self.conditions))
        self.assertLessEqual({row["durum"] for row in self.rules}, condition_ids)
        concepts = {row["kavram_id"] for row in read_rows("sozluk/kavram.csv")}
        for row in self.rules:
            with self.subTest(rule=row["kural_id"]):
                if row["kural_turu"] in {"varlik", "icerebilir"}:
                    self.assertLessEqual(set(row["hedef"].split("|")), concepts)
                if row["muaf"]:
                    self.assertLessEqual(set(row["muaf"].split("|")), concepts)

    def test_lactose_and_sulfite_rules_cover_reviewed_targets(self):
        by_id = {row["kural_id"]: row for row in self.rules}
        lactose_targets = {
            "en:lactose", "en:milk", "en:milk-powder", "en:whey", "en:cream", "en:yogurt",
            "en:butter", "en:cheese", "en:casein", "en:kefir", "en:ice-cream",
        }
        sulfite_targets = {
            "E220", "E221", "E222", "E223", "E224", "E225", "E226", "E227", "E228", "en:sulfite",
        }

        with self.subTest(rule="LAK-01"):
            self.assertEqual(set(by_id["LAK-01"]["hedef"].split("|")), lactose_targets)
            self.assertNotIn("en:dairy", set(by_id["LAK-01"]["hedef"].split("|")))

        with self.subTest(rule="SUL-01"):
            self.assertEqual(set(by_id["SUL-01"]["hedef"].split("|")), sulfite_targets)

        expected_may_contain = {
            "LAK-03": ("laktoz_intoleransi", lactose_targets),
            "SUL-03": ("sulfit_hassasiyeti", sulfite_targets),
        }
        for rule_id, (condition, targets) in expected_may_contain.items():
            with self.subTest(rule=rule_id):
                row = by_id[rule_id]
                self.assertEqual(row["durum"], condition)
                self.assertEqual(row["kural_turu"], "icerebilir")
                self.assertEqual(set(row["hedef"].split("|")), targets)
                self.assertEqual(row["sonuc"], "Dikkat")
                self.assertEqual(row["kaynak_id"], "ekip-karari")
                self.assertEqual(row["kaynak_turu"], "ekip_karari")
                self.assertEqual(row["durum_satir"], "taslak")
                self.assertEqual(row["bagimlilik"], "")
                # A draft row may carry the first review; the second one is still missing.
                self.assertNotEqual(row["kontrol_eden_1"], row["yazan"])
                self.assertEqual(row["kontrol_eden_2"], "")

    def test_legacy_rule_fields_are_migrated(self):
        migrated_rules = {row["kural_id"]: row for row in self.rules}
        for rule_id, old in self.old_rules.items():
            new = migrated_rules[rule_id]
            with self.subTest(rule=rule_id):
                self.assertEqual(new["durum"], old["durum"])
                revised_fields = RULE_REVISIONS.get(rule_id, {})
                expected_fields = {
                    "kural_turu": old["kural_turu"],
                    "hedef": old["hedef"],
                    "aciklama_tr": old["aciklama"],
                    "sonuc": "" if old["kural_turu"] == "miktar" else old["sonuc"],
                }
                expected_fields.update(revised_fields)
                for field, expected in expected_fields.items():
                    self.assertEqual(new[field], expected)
                for field, expected in revised_fields.items():
                    self.assertEqual(new[field], expected)
                parameter = old["parametre"]
                if parameter.startswith("muaf="):
                    expected_exemptions = revised_fields.get("muaf", parameter.removeprefix("muaf="))
                    self.assertEqual(new["muaf"], expected_exemptions)
                elif old["kural_turu"] == "miktar" and rule_id not in RULE_REVISIONS:
                    self.assertEqual(new["bantlar"], parameter)

                if parameter.startswith("yalniz_"):
                    expected_dependency = revised_fields.get("bagimlilik", DEPENDENCIES[rule_id])
                    self.assertEqual(new["bagimlilik"], expected_dependency)

    def test_amount_bands(self):
        for row in self.rules:
            if row["kural_turu"] != "miktar":
                continue
            with self.subTest(rule=row["kural_id"]):
                bases = []
                for group in row["bantlar"].split(";"):
                    basis, steps = group.split(":", 1)
                    bases.append(basis)
                    thresholds = []
                    for step in steps.split("|"):
                        limit, label = step.split("=", 1)
                        outcome_to_api(label)
                        thresholds.append(limit)
                    self.assertEqual(thresholds[-1], ">")
                    bounds = [float(value) for value in thresholds[:-1]]
                    self.assertTrue(bounds)
                    self.assertTrue(all(math.isfinite(value) for value in bounds))
                    self.assertEqual(bounds, sorted(set(bounds)))
                self.assertIn(sorted(bases), [["her_ikisi"], ["kati", "sivi"]])

    def test_dependencies_point_to_first_pass_in_same_condition(self):
        by_id = {row["kural_id"]: row for row in self.rules}
        for row in self.rules:
            if not row["bagimlilik"]:
                continue
            with self.subTest(rule=row["kural_id"]):
                for rule_id in row["bagimlilik"].split("|"):
                    dependency = by_id[rule_id]
                    self.assertEqual(dependency["durum"], row["durum"])
                    self.assertEqual(dependency["bagimlilik"], "")
                    self.assertNotEqual(dependency["kural_turu"], "varsayilan")

    def test_derived_sodium_field(self):
        self.assertEqual(read_rows("kurallar/turetilen_alanlar.csv"), [{
            "alan": "sodyum_g_100", "kaynak_alan": "tuz_g_100",
            "bolen": "2.5", "kaynak_id": "eu-1169-2011",
        }])
