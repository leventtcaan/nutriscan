"""Knowledge-base validator (#16): docs/tasarim/04-veri-modeli.md §4. Each test breaks one thing in a copy of the
repository's data/ and checks that the validator names it. The unbroken data must have no errors.

Structural rules are errors for every row; completeness rules (a default without a may-contain row) are errors only for
active rows and warnings for drafts, because drafts are work in progress by definition (04 §4).
"""
import csv
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

from nutriscan.kb import validate
from rule_fixture import copy_data_with_fixture

DATA = pathlib.Path(__file__).resolve().parents[1] / "data"
REVIEW = {"durum_satir": "etkin", "kontrol_eden_1": "Ayşe", "kontrol_eden_2": "Mehmet", "kontrol_tarihi": "2026-11-28"}


class BrokenCopy:
    """A throwaway copy of data/ whose rule table is the fixed test table (tests/fixtures/kurallar.csv), with helpers
    that edit one CSV cell or row. The broken-row tests then name fixture rows and do not move with the product table."""

    def __init__(self, test):
        self.root = pathlib.Path(tempfile.mkdtemp())
        self.data = copy_data_with_fixture(self.root, DATA)
        test.addCleanup(shutil.rmtree, self.root)

    def rows(self, rel):
        with open(self.data / rel, encoding="utf-8", newline="") as f:
            reader = csv.DictReader(f)
            return list(reader.fieldnames), list(reader)

    def write(self, rel, header, rows):
        with open(self.data / rel, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=header)
            writer.writeheader()
            writer.writerows(rows)

    def edit(self, rel, key, key_value, **changes):
        header, rows = self.rows(rel)
        hit = [r for r in rows if r[key] == key_value]
        assert hit, (rel, key_value)
        for r in hit:
            r.update(changes)
        self.write(rel, header, rows)

    def rule(self, rule_id, **changes):
        self.edit("kurallar/kurallar.csv", "kural_id", rule_id, **changes)

    def append(self, rel, row):
        header, rows = self.rows(rel)
        self.write(rel, header, rows + [{k: row.get(k, "") for k in header}])


def codes(issues):
    return {i.code for i in issues}


class ValidatorTest(unittest.TestCase):
    def setUp(self):
        self.copy = BrokenCopy(self)

    def report(self):
        return validate(self.copy.data)

    def assertError(self, code):
        report = self.report()
        self.assertIn(code, codes(report.errors), [f"{i.code}: {i.message}" for i in report.errors])
        hit = next(i for i in report.errors if i.code == code)
        self.assertTrue(hit.path and hit.message)

    def assertWarning(self, code):
        report = self.report()
        self.assertNotIn(code, codes(report.errors))
        self.assertIn(code, codes(report.warnings))

    # --- the repository's own data -------------------------------------------------------------------------------
    def test_repository_data_has_no_errors(self):
        report = validate(DATA)
        self.assertEqual([f"{i.code} {i.path}:{i.row} {i.message}" for i in report.errors], [])

    def test_unbroken_fixture_copy_has_no_errors(self):
        # Baseline for every broken-copy test below: the only error each of them sees is the one it introduced.
        self.assertEqual([f"{i.code} {i.path}:{i.row} {i.message}" for i in self.report().errors], [])

    def test_missing_sources_file_is_a_warning_while_no_rule_is_active(self):
        (self.copy.data / "kaynaklar.csv").unlink(missing_ok=True)
        self.assertWarning("sources_file_missing")

    def test_missing_language_pattern_file_is_an_error(self):
        (self.copy.data / "sozluk" / "dil_kaliplari.toml").unlink()
        self.assertError("patterns_unreadable")

    def test_language_pattern_file_without_a_required_key_is_an_error(self):
        path = self.copy.data / "sozluk" / "dil_kaliplari.toml"
        path.write_text(path.read_text(encoding="utf-8").replace("negations =", "negasyon ="), encoding="utf-8")
        self.assertError("patterns_missing_key")

    def test_language_pattern_list_given_as_a_string_or_with_a_blank_entry_is_an_error(self):
        path = self.copy.data / "sozluk" / "dil_kaliplari.toml"
        original = path.read_text(encoding="utf-8")
        for broken in (original.replace('may_contain_verbs = ["içerebilir", "bulunabilir"]', 'may_contain_verbs = "içerebilir"'),
                       original.replace('may_contain_verbs = ["içerebilir", "bulunabilir"]', 'may_contain_verbs = ["içerebilir", " "]'),
                       original.replace('gluten_free = ["glutensiz"]', 'gluten_free = "glutensiz"')):
            with self.subTest(broken=broken[:0]):
                self.assertNotEqual(broken, original)
                path.write_text(broken, encoding="utf-8")
                self.assertError("patterns_invalid")

    def test_language_pattern_file_with_a_wrong_value_shape_is_an_error(self):
        path = self.copy.data / "sozluk" / "dil_kaliplari.toml"
        text = path.read_text(encoding="utf-8").split("[claims]")[0]
        path.write_text("claims = 1\n" + text, encoding="utf-8")
        self.assertError("patterns_invalid")

    # --- rule table: structure ---------------------------------------------------------------------------------------
    def test_missing_column(self):
        header, rows = self.copy.rows("kurallar/kurallar.csv")
        header.remove("bagimlilik")
        self.copy.write("kurallar/kurallar.csv", header, [{k: r[k] for k in header} for r in rows])
        self.assertError("missing_column")

    def test_missing_column_in_every_other_table(self):
        for rel, column in (("kurallar/durumlar.csv", "gereken_besin"), ("kurallar/turetilen_alanlar.csv", "bolen"),
                            ("sozluk/kavram.csv", "ust_kavramlar"), ("sozluk/esanlamli.csv", "dil"),
                            ("sozluk/ekip_esanlamli.csv", "durum")):
            with self.subTest(rel):
                header, rows = self.copy.rows(rel)
                self.copy.write(rel, [c for c in header if c != column], [{k: v for k, v in r.items() if k != column} for r in rows])
                self.assertError("missing_column")
                self.copy.write(rel, header, rows)

    def test_an_active_row_that_waits_for_a_draft_is_named(self):
        """The service leaves such a row out (D1), and nothing else says so."""
        self.write_sources()
        self.copy.rule("PKU-02", **REVIEW)
        self.assertWarning("dependency_not_active")

    def test_duplicate_rule_id(self):
        _, rows = self.copy.rows("kurallar/kurallar.csv")
        self.copy.append("kurallar/kurallar.csv", rows[0])
        self.assertError("duplicate_rule_id")

    def test_outcome_outside_the_four_labels(self):
        self.copy.rule("CEL-01", sonuc="Güvenli")
        self.assertError("bad_outcome")

    def test_unknown_rule_type(self):
        self.copy.rule("CEL-01", kural_turu="yasak")
        self.assertError("bad_rule_type")

    def test_unknown_row_status(self):
        self.copy.rule("CEL-01", durum_satir="aktif")
        self.assertError("bad_status")

    def test_unknown_condition(self):
        self.copy.rule("CEL-01", durum="astim")
        self.assertError("unknown_condition")

    def test_unknown_source_kind(self):
        self.copy.rule("CEL-01", kaynak_turu="blog")
        self.assertError("bad_source_kind")

    def test_unknown_target_concept(self):
        self.copy.rule("CEL-01", hedef="en:gluten|en:unicorn")
        self.assertError("unknown_concept")

    def test_unknown_exempt_concept(self):
        self.copy.rule("CEL-01", muaf="en:unicorn")
        self.assertError("unknown_concept")

    def test_claim_rule_needs_a_target(self):
        # An empty claim target is a substring of every label: the rule would fire everywhere ("Engel bulunmadı").
        self.copy.rule("CEL-03", hedef="")
        self.assertError("claim_target_missing")

    def test_amount_target_must_be_a_nutrition_field(self):
        self.copy.rule("DM-01", hedef="seker")
        self.assertError("bad_nutrient")

    # --- bands ------------------------------------------------------------------------------------------------------
    def test_band_syntax(self):
        self.copy.rule("DM-01", bantlar="kati:abc=Dikkat")
        self.assertError("band_syntax")

    def test_band_limits_must_increase(self):
        self.copy.rule("HT-01", bantlar="her_ikisi:0.12=Engel bulunmadı|0.04=Engel bulunmadı|>=Dikkat")
        self.assertError("band_order")

    def test_bands_must_cover_solids_and_liquids(self):
        """A liquid without a band would pass the rule by without a word, whatever its sugar."""
        for bands in ("kati:5=Engel bulunmadı|>=Dikkat", "sivi:2.5=Engel bulunmadı|>=Dikkat"):
            with self.subTest(bands):
                self.copy.rule("DM-01", bantlar=bands)
                self.assertError("band_missing")

    def test_band_must_end_with_open_step(self):
        self.copy.rule("HT-01", bantlar="her_ikisi:0.04=Engel bulunmadı|0.12=Dikkat")
        self.assertError("band_last_step")

    def test_band_outcome_must_be_a_label(self):
        self.copy.rule("HT-01", bantlar="her_ikisi:0.04=Güvenli|>=Dikkat")
        self.assertError("bad_outcome")

    def test_amount_rule_needs_bands(self):
        self.copy.rule("HT-01", bantlar="")
        self.assertError("band_syntax")

    # --- dependencies -----------------------------------------------------------------------------------------------
    def test_dependency_on_unknown_rule(self):
        self.copy.rule("CEL-03", bagimlilik="CEL-99")
        self.assertError("dependency_unknown")

    def test_dependency_on_another_condition(self):
        self.copy.rule("CEL-03", bagimlilik="LAK-01")
        self.assertError("dependency_other_condition")

    def test_dependency_on_a_dependent_rule(self):
        self.copy.rule("CEL-04", bagimlilik="CEL-01|CEL-03")      # CEL-03 itself depends on CEL-01
        self.assertError("dependency_not_first_pass")

    # --- review (K6) ------------------------------------------------------------------------------------------------
    def test_active_row_needs_two_reviewers(self):
        self.copy.rule("CEL-01", **{**REVIEW, "kontrol_eden_2": ""})
        self.assertError("reviewer_missing")

    def test_active_row_reviewers_must_differ(self):
        self.copy.rule("CEL-01", **{**REVIEW, "kontrol_eden_2": " ayşe "})
        self.assertError("reviewer_duplicate")

    def test_author_cannot_review(self):
        _, rows = self.copy.rows("kurallar/kurallar.csv")
        author = next(r for r in rows if r["kural_id"] == "CEL-01")["yazan"]
        self.copy.rule("CEL-01", **{**REVIEW, "kontrol_eden_1": author})
        self.assertError("reviewer_is_author")

    def test_active_row_needs_a_review_date(self):
        self.copy.rule("CEL-01", **{**REVIEW, "kontrol_tarihi": ""})
        self.assertError("review_date_missing")

    def test_reviewed_valid_row_is_clean(self):
        self.write_sources()
        self.copy.rule("CEL-01", **REVIEW)
        report = self.report()
        self.assertEqual([i for i in report.errors if i.row == "CEL-01"], [])

    # --- completeness (A2 in the schema) ----------------------------------------------------------------------------
    def test_active_reassuring_default_needs_a_may_contain_row(self):
        self.drop_may_contain("laktoz_intoleransi")
        self.copy.rule("LAK-01", **REVIEW)
        self.copy.rule("LAK-02", **REVIEW)
        self.assertError("default_without_may_contain")

    def drop_may_contain(self, condition):
        header, rows = self.copy.rows("kurallar/kurallar.csv")
        self.copy.write("kurallar/kurallar.csv", header,
                        [r for r in rows if not (r["durum"] == condition and r["kural_turu"] == "icerebilir")])

    def test_non_reassuring_default_needs_no_may_contain_row(self):
        # PKU-02 says "Doğrulanamadı": it cannot give false reassurance, so 04 §4 rule 4 does not apply to it.
        self.write_sources()
        self.copy.rule("PKU-01", **REVIEW)
        self.copy.rule("PKU-02", **REVIEW)
        report = self.report()
        self.assertNotIn("PKU-02", [i.row for i in report.errors + report.warnings if i.code == "default_without_may_contain"])

    def test_draft_reassuring_default_is_only_a_warning(self):
        self.drop_may_contain("laktoz_intoleransi")
        self.assertWarning("default_without_may_contain")

    def test_draft_may_contain_row_does_not_satisfy_an_active_default(self):
        # The service never evaluates a draft row, so it cannot stand in for the may-contain check (D4 in the schema).
        self.drop_may_contain("laktoz_intoleransi")
        self.copy.append("kurallar/kurallar.csv", {"kural_id": "LAK-99", "durum": "laktoz_intoleransi", "kural_turu": "icerebilir",
                                                   "hedef": "en:milk", "sonuc": "Dikkat", "aciklama_tr": "test",
                                                   "kaynak_id": "eu-1169-2011", "kaynak_turu": "mevzuat", "surum": "1",
                                                   "durum_satir": "taslak", "yazan": "Test"})
        self.copy.rule("LAK-01", **REVIEW)
        self.copy.rule("LAK-02", **REVIEW)
        self.assertError("default_without_may_contain")

    # --- sources (red line 7) ---------------------------------------------------------------------------------------
    def write_sources(self, **override):
        _, rules = self.copy.rows("kurallar/kurallar.csv")
        header = ["kaynak_id", "baslik", "url", "surum_tarihi", "lisans", "lisans_durumu", "alinan_alanlar", "tur", "kontrol_eden"]
        rows = [{"kaynak_id": sid, "baslik": f"Belge {sid}", "url": "", "surum_tarihi": "2026-10-22", "lisans": "kamu",
                 "lisans_durumu": "dogrulandi", "alinan_alanlar": "", "tur": "mevzuat", "kontrol_eden": ""}
                for sid in sorted({r["kaynak_id"] for r in rules})]
        rows[0].update(override)
        self.copy.write("kaynaklar.csv", header, rows)
        return rows[0]["kaynak_id"]

    def test_sources_file_present_and_complete_is_clean(self):
        self.write_sources()
        self.assertNotIn("sources_file_missing", codes(self.report().warnings))
        self.assertNotIn("unknown_source", codes(self.report().errors))

    def test_active_rule_needs_the_sources_file(self):
        (self.copy.data / "kaynaklar.csv").unlink(missing_ok=True)
        self.copy.rule("CEL-01", **REVIEW)
        self.assertError("source_unverified")

    def test_active_rule_needs_a_verified_section_and_version(self):
        self.write_sources()
        for changes in ({"kaynak_bolum": "[..]"}, {"kaynak_bolum": ""}, {"surum": ""}):
            with self.subTest(**changes):
                self.copy.rule("CKD-02", **REVIEW, **changes)
                self.assertError("source_unverified")

    def test_sources_file_needs_its_columns(self):
        self.write_sources()
        header, rows = self.copy.rows("kaynaklar.csv")
        header.remove("baslik")
        self.copy.write("kaynaklar.csv", header, [{k: r[k] for k in header} for r in rows])
        self.assertError("missing_column")

    def test_rule_source_must_be_listed(self):
        self.write_sources()
        self.copy.rule("CEL-01", kaynak_id="uydurma-2026")
        self.assertError("unknown_source")

    def test_source_license_placeholder_is_an_error(self):
        self.write_sources(lisans="[..]")
        self.assertError("license_missing")

    def test_research_only_license_is_a_warning(self):
        self.write_sources(lisans_durumu="arastirma_kullanimi")
        self.assertWarning("license_research_only")

    # --- derived fields ---------------------------------------------------------------------------------------------
    def test_derived_field_divisor_must_be_a_number(self):
        self.copy.edit("kurallar/turetilen_alanlar.csv", "alan", "sodyum_g_100", bolen="abc")
        self.assertError("bad_derived_field")

    # --- concepts and aliases ---------------------------------------------------------------------------------------
    # A duplicate id is always an error. A missing parent is an error when it can change a rule's evaluation: a
    # team-entered row, a concept a rule names (hedef/muaf), or a parent spelled as a rule's E-number target.
    # Elsewhere in the OFF import it is a warning.
    def concept(self, concept_id):
        _, rows = self.copy.rows("sozluk/kavram.csv")
        return next(r for r in rows if r["kavram_id"] == concept_id)

    def test_duplicate_concept_id_is_an_error(self):
        """Also in the OFF import: the dictionary would silently keep the last row, and a database primary key rejects it."""
        for concept_id in ("E338", "E100"):          # a rule target and a concept no rule names
            self.copy.append("sozluk/kavram.csv", self.concept(concept_id))
        self.assertEqual({i.row for i in self.report().errors if i.code == "concept_duplicate"}, {"E338", "E100"})

    def test_team_parent_rows_are_checked(self):
        good = {"kavram_id": "en:sugar", "ust_id": "en:wheat", "iliski": "IS_A", "gerekce": "test", "durum": "taslak"}
        cases = {"team_parent_unknown_concept": {"ust_id": "en:unicorn"}, "team_parent_bad_relation": {"iliski": "SAME_AS"},
                 "team_parent_reason_missing": {"gerekce": " "}, "concept_cycle": {"kavram_id": "en:cereal"},
                 "team_parent_opens_exemption": {"ust_id": "en:wheat-dextrose"},
                 "team_parent_unreviewed": {"durum": "etkin"}}
        original = self.copy.rows("sozluk/ekip_ust_kavram.csv")
        for code, change in cases.items():
            with self.subTest(code):
                self.copy.write("sozluk/ekip_ust_kavram.csv", *original)
                self.copy.append("sozluk/ekip_ust_kavram.csv", {**good, **change})
                self.assertError(code)

    def test_team_name_rows_are_checked(self):
        good = {"kavram_id": "en:tea", "ad_tr": "çay", "durum": "taslak"}
        original = self.copy.rows("sozluk/ekip_ad.csv")
        for code, change in {"team_name_unknown_concept": {"kavram_id": "en:unicorn"}, "team_name_invalid": {"ad_tr": " "},
                             "team_name_unreviewed": {"durum": "etkin"}}.items():
            with self.subTest(code):
                self.copy.write("sozluk/ekip_ad.csv", *original)
                self.copy.append("sozluk/ekip_ad.csv", {**good, **change})
                self.assertError(code)

    def test_team_parent_exemption_is_checked_per_rule(self):
        """en:gluten-free-oats is a target of CEL-06 and an exemption of CEL-05: a link to it would clear plain oats."""
        shutil.copyfile(DATA / "kurallar" / "kurallar.csv", self.copy.data / "kurallar" / "kurallar.csv")
        self.copy.append("sozluk/ekip_ust_kavram.csv", {"kavram_id": "en:oat-flakes", "ust_id": "en:gluten-free-oats", "iliski": "IS_A",
                                                        "gerekce": "test", "durum": "taslak"})
        self.assertError("team_parent_opens_exemption")

    def test_team_parent_file_needs_its_columns(self):
        header, rows = self.copy.rows("sozluk/ekip_ust_kavram.csv")
        self.copy.write("sozluk/ekip_ust_kavram.csv", [c for c in header if c != "ust_id"],
                        [{k: v for k, v in row.items() if k != "ust_id"} for row in rows])
        self.assertError("missing_column")

    def test_missing_parent_of_a_rule_concept_is_an_error(self):
        self.copy.edit("sozluk/kavram.csv", "kavram_id", "en:wheat-glucose-syrup", ust_kavramlar="en:unicorn")
        self.assertError("concept_parent_missing")

    def test_missing_parent_spelled_as_a_rule_target_is_an_error(self):
        # An OFF ingredient pointing at 'en:e450' cannot reach the rule target E450 (CKD-02): a silent miss.
        self.copy.edit("sozluk/kavram.csv", "kavram_id", "E100", ust_kavramlar="en:e450")
        self.assertError("concept_parent_missing")

    def test_missing_parent_in_the_off_import_is_a_warning(self):
        self.copy.edit("sozluk/kavram.csv", "kavram_id", "E100", ust_kavramlar="en:unicorn")
        self.assertWarning("concept_parent_missing")

    def test_is_a_cycle(self):
        self.copy.edit("sozluk/kavram.csv", "kavram_id", "en:glucose-syrup", ust_kavramlar="en:wheat-glucose-syrup")
        self.assertError("concept_cycle")

    def test_active_team_alias_needs_two_reviewers(self):
        self.copy.edit("sozluk/ekip_esanlamli.csv", "metin", "emülgatör", durum="etkin", onaylayan_1="Ayşe", onaylayan_2="")
        self.assertError("alias_unreviewed")

    def test_ambiguous_alias_is_listed(self):
        self.copy.append("sozluk/esanlamli.csv", {"kavram_id": "en:sugar", "metin": "glikoz şurubu", "dil": "tr",
                                                   "iliski": "SAME_AS", "kaynak": "test"})
        hits = [i for i in self.report().warnings if i.code == "alias_ambiguous" and "glikoz şurubu" in i.message]
        self.assertTrue(hits)


class ConfiguredRuleFileTest(unittest.TestCase):
    def test_validator_checks_the_file_the_service_loads(self):
        with mock.patch.dict("os.environ", {"NUTRISCAN_RULES_FILE": "kurallar_v0.csv"}):
            self.assertIn("missing_column", codes(validate(DATA).errors))   # the legacy table lacks the new columns


class CommandLineTest(unittest.TestCase):
    def run_cli(self, data):
        return subprocess.run([sys.executable, "-m", "nutriscan.kb", "validate", "--data", str(data)],
                              capture_output=True, text=True)

    def test_exit_code_and_output(self):
        ok = self.run_cli(DATA)
        self.assertEqual(ok.returncode, 0, ok.stdout + ok.stderr)
        copy = BrokenCopy(self)
        copy.rule("CEL-01", sonuc="Güvenli")
        bad = self.run_cli(copy.data)
        self.assertEqual(bad.returncode, 1)
        self.assertIn("bad_outcome", bad.stdout)
        self.assertIn("CEL-01", bad.stdout)


if __name__ == "__main__":
    unittest.main()
