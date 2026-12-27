"""C5 semantic candidate search (issue #26, docs/tasarim/05-esleme-hatti.md §4, 04 §5).

Qdrant only proposes candidates; the deterministic acceptance rule below decides, and every doubt ends in abstain, which
the rule engine treats as unrecognised (red line 3). The embedding model is not chosen yet (#27): tests use a fake one.
"""
import hashlib
import io
import json
import math
import os
import unittest
import urllib.error
import uuid
from unittest import mock

from nutriscan import config
from nutriscan.config import SemanticSettings
from nutriscan.matching import UNRECOGNISED_METHODS, Dictionary, Match
from nutriscan.matching import semantic
from nutriscan.matching.qdrant import QdrantIndex
from nutriscan.matching.semantic import Hit, SemanticMatcher
from nutriscan.pipeline import analyze, match_all
from nutriscan.rules import load_rules
from nutriscan.text import split_label

SETTINGS = SemanticSettings(enabled=True, top_k=5, model="fake-model", revision="r1", tau=0.8, delta=0.05)
DICTIONARY = Dictionary()


class FakeEmbedder:
    model, revision, dimension = "fake-model", "r1", 8

    def __init__(self):
        self.calls = []

    def embed(self, texts):
        self.calls.append(list(texts))
        out = []
        for t in texts:
            digest = hashlib.sha256(t.encode("utf-8")).digest()
            vector = [b - 128 for b in digest[:self.dimension]]
            norm = math.sqrt(sum(v * v for v in vector)) or 1.0
            out.append([v / norm for v in vector])
        return out


class FakeIndex:
    def __init__(self, hits=(), error=None):
        self.hits, self.error, self.queries = list(hits), error, []

    def search(self, vector, top_k):
        self.queries.append((vector, top_k))
        if self.error:
            raise self.error
        return self.hits[:top_k]


def matcher(hits=(), settings=SETTINGS, error=None, embedder=None):
    return SemanticMatcher(DICTIONARY, embedder or FakeEmbedder(), FakeIndex(hits, error), settings)


SUGAR, SALT, E330, ADDITIVE_CLASS = "en:sugar", "en:salt", "E330", "en:emulsifier"


class AcceptanceRuleTest(unittest.TestCase):
    def test_clear_best_candidate_is_accepted(self):
        m = matcher([Hit(SUGAR, "şeker", 0.93), Hit(SALT, "tuz", 0.70)]).match("zxqv şekerim")
        self.assertEqual((m.concept_id, m.method, m.score, m.alias), (SUGAR, "semantic", 0.93, "şeker"))
        self.assertEqual(m.scored_candidates, [{"concept_id": SUGAR, "alias": "şeker", "score": 0.93},
                                               {"concept_id": SALT, "alias": "tuz", "score": 0.7}])
        self.assertEqual(m.candidates, [])      # engine reads candidates as ambiguous concepts: must stay empty

    def test_below_tau_abstains(self):
        m = matcher([Hit(SUGAR, "şeker", 0.79)]).match("zxqv şekerim")
        self.assertEqual((m.method, m.concept_id), ("abstain", ""))
        self.assertEqual(m.scored_candidates[0]["concept_id"], SUGAR)

    def test_tau_itself_is_accepted(self):
        self.assertEqual(matcher([Hit(SUGAR, "şeker", 0.8)]).match("x").method, "semantic")

    def test_close_second_concept_abstains(self):
        """Sorbic ↔ ascorbic acid: two near candidates of different concepts are a coin toss (05 §5)."""
        m = matcher([Hit(SUGAR, "şeker", 0.90), Hit(SALT, "tuz", 0.86)]).match("x")
        self.assertEqual((m.method, m.concept_id), ("abstain", ""))

    def test_gap_equal_to_delta_is_accepted(self):
        self.assertEqual(matcher([Hit(SUGAR, "şeker", 0.90), Hit(SALT, "tuz", 0.85)]).match("x").method, "semantic")

    def test_two_aliases_of_the_same_concept_do_not_trigger_the_gap_rule(self):
        hits = [Hit(SUGAR, "şeker", 0.90), Hit(SUGAR, "toz şeker", 0.89), Hit(SALT, "tuz", 0.70)]
        self.assertEqual(matcher(hits).match("x").concept_id, SUGAR)

    def test_gap_is_measured_against_the_first_other_concept(self):
        hits = [Hit(SUGAR, "şeker", 0.90), Hit(SUGAR, "toz şeker", 0.89), Hit(SALT, "tuz", 0.88)]
        self.assertEqual(matcher(hits).match("x").method, "abstain")

    def test_hits_are_ranked_by_score_whatever_order_the_index_returns(self):
        m = matcher([Hit(SALT, "tuz", 0.70), Hit(SUGAR, "şeker", 0.93)]).match("x")
        self.assertEqual(m.concept_id, SUGAR)

    def test_unresolved_e_code_never_resolves_by_similarity(self):
        self.assertEqual(matcher([Hit(SUGAR, "şeker", 0.95)]).match("e 9999").method, "abstain")
        self.assertEqual(matcher([Hit(ADDITIVE_CLASS, "emülgatör", 0.95)]).match("e 9999").method, "abstain")

    def test_a_printed_e_code_is_never_replaced_by_another_one(self):
        """Red line 4: "E9999" names one substance; a similar-looking E330 is a different chemical, not a match."""
        self.assertEqual(matcher([Hit(E330, "sitrik asit", 0.95)]).match("e 9999").method, "abstain")
        self.assertEqual(matcher([Hit(E330, "E330", 0.99)]).match("e 331").method, "abstain")

    def test_a_single_substance_is_never_reached_by_similarity(self):
        """Red line 4: only a label that names the one substance binds to it; "sülfit karışımı" is not E220."""
        self.assertEqual(matcher([Hit("E220", "kükürt dioksit", 0.99)]).match("sülfit karışımı").method, "abstain")
        self.assertEqual(matcher([Hit(E330, "sitrik asit", 0.99)]).match("limon asidi tozu").method, "abstain")
        self.assertEqual(matcher([Hit(ADDITIVE_CLASS, "emülgatör", 0.99)]).match("emülsiyon yapıcı").concept_id,
                         ADDITIVE_CLASS)                                  # a class stays a class: allowed

    def test_equal_scores_of_one_concept_are_ordered_deterministically(self):
        hits = [Hit(SUGAR, "toz şeker", 0.9), Hit(SUGAR, "şeker", 0.9)]
        a, b = matcher(hits).match("x"), matcher(hits[::-1]).match("x")
        self.assertEqual((a.alias, a.scored_candidates), (b.alias, b.scored_candidates))

    def test_full_page_of_one_concept_cannot_establish_the_gap(self):
        """Five close aliases of one concept hide where the first other concept is; risk only goes up (red line 3)."""
        hits = [Hit(SUGAR, f"şeker {i}", 0.95 - i / 1000) for i in range(5)]
        self.assertEqual(matcher(hits).match("x").method, "abstain")
        self.assertEqual(matcher(hits[:4]).match("x").concept_id, SUGAR)     # fewer than top_k: nothing hidden

    def test_full_page_decides_by_its_last_score(self):
        """An unseen competitor scores at most the page's last score; the outcome must not depend on which of the
        tied hits at the cut-off the index returned."""
        far = [Hit(SUGAR, "şeker", 0.95)] + [Hit(SUGAR, f"şeker {i}", 0.70) for i in range(4)]
        self.assertEqual(matcher(far).match("x").concept_id, SUGAR)      # 0.95 − 0.70 ≥ δ whoever is unseen
        mixed = [Hit(SUGAR, "şeker", 0.95)] + [Hit(SUGAR, "şeker 1", 0.70)] * 3 + [Hit(SALT, "tuz", 0.70)]
        self.assertEqual(matcher(mixed).match("x").concept_id, SUGAR)    # same answer when a tied other concept shows

    def test_tied_concepts_abstain_even_when_delta_is_zero(self):
        """Otherwise the index's return order would pick the concept (NFR-1)."""
        zero = SemanticSettings(True, 5, "fake-model", "r1", 0.8, 0.0)
        for hits in ([Hit(SUGAR, "şeker", 0.9), Hit(SALT, "tuz", 0.9)], [Hit(SALT, "tuz", 0.9), Hit(SUGAR, "şeker", 0.9)]):
            with self.subTest(first=hits[0].concept_id):
                self.assertEqual(matcher(hits, settings=zero).match("x").method, "abstain")
        self.assertEqual(matcher([Hit(SUGAR, "şeker", 0.9), Hit(SALT, "tuz", 0.89)], settings=zero).match("x").method,
                         "semantic")

    def test_candidate_missing_from_the_dictionary_abstains(self):
        """A stale collection may hold a concept the current dictionary no longer has."""
        self.assertEqual(matcher([Hit("en:unicorn", "tekboynuz", 0.99)]).match("x").method, "abstain")

    def test_no_candidate_is_unknown(self):
        m = matcher([]).match("x")
        self.assertEqual((m.method, m.scored_candidates), ("unknown", []))

    def test_index_failure_is_unknown_not_an_error(self):
        for error in (urllib.error.URLError("down"), TimeoutError(), ConnectionError()):
            with self.subTest(error=type(error).__name__):
                self.assertEqual(matcher(error=error).match("x").method, "unknown")

    def test_query_uses_top_k_and_the_mention_text(self):
        embedder, index = FakeEmbedder(), FakeIndex([Hit(SUGAR, "şeker", 0.9)])
        SemanticMatcher(DICTIONARY, embedder, index, SETTINGS).match("zxqv şekerim")
        self.assertEqual(embedder.calls, [["zxqv şekerim"]])
        self.assertEqual(index.queries[0][1], 5)

    def test_at_most_five_candidates_are_reported(self):
        """openapi Match.candidates maxItems 5, whatever top_k says."""
        hits = [Hit(f"en:c{i}", f"a{i}", 0.5 - i / 100) for i in range(8)]
        m = matcher(hits, settings=SemanticSettings(True, 8, "fake-model", "r1", 0.8, 0.05)).match("x")
        self.assertEqual(len(m.scored_candidates), 5)

    def test_scores_use_the_configured_precision(self):
        m = matcher([Hit(SUGAR, "şeker", 0.93456)]).match("x")
        self.assertEqual(m.score, 0.935)


class MatcherSetupTest(unittest.TestCase):
    def test_disabled_settings_are_refused(self):
        with self.assertRaisesRegex(ValueError, "enabled"):
            matcher(settings=SemanticSettings(False, 5, None, None, None, None))

    def test_embedder_must_be_the_configured_model_and_revision(self):
        """versions.embedding_model must name the model that really produced the vectors."""
        for model, revision in (("other", "r1"), ("fake-model", "r2")):
            embedder = FakeEmbedder()
            embedder.model, embedder.revision = model, revision
            with self.subTest(model=model, revision=revision), self.assertRaisesRegex(ValueError, "model|revision"):
                matcher(embedder=embedder)

    def test_abstain_is_unrecognised(self):
        self.assertIn("abstain", UNRECOGNISED_METHODS)


class PipelineTest(unittest.TestCase):
    def test_only_unknown_mentions_reach_the_semantic_step(self):
        mentions, _, _ = split_label("şeker, zxqv şekerim, zeytin yaprağı özütü (E330)")
        embedder = FakeEmbedder()
        sm = SemanticMatcher(DICTIONARY, embedder, FakeIndex([Hit(SALT, "tuz", 0.95)]), SETTINGS)
        methods = {m.norm: x.method for m, x in match_all(DICTIONARY, mentions, semantic=sm)}
        self.assertEqual(methods["şeker"], "exact")
        self.assertEqual(methods["zxqv şekerim"], "semantic")
        self.assertEqual(methods["zeytin yaprağı özütü"], "function_label")     # checked before C5
        self.assertEqual(methods["e330"], "e_code")
        self.assertEqual(embedder.calls, [["zxqv şekerim"]])

    def test_a_warning_left_inside_an_ingredient_is_not_sent_to_c5(self):
        """"şeker (buğday içerebilir)": the warning is already a may-contain mention; matching the leftover ingredient
        copy would turn "may contain wheat" into "contains wheat"."""
        embedder = FakeEmbedder()
        sm = SemanticMatcher(DICTIONARY, embedder, FakeIndex([Hit("en:wheat", "buğday", 0.95)]), SETTINGS)
        result = analyze("şeker (buğday içerebilir)", {}, False, ["colyak"], rules=load_rules(include_drafts=True),
                         include_drafts=True, semantic=sm)
        self.assertEqual({m.norm: x.method for m, x in result.matched}["buğday içerebilir"], "unknown")
        self.assertNotIn(["buğday içerebilir"], embedder.calls)

    def test_may_contain_mentions_also_reach_the_semantic_step(self):
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat", "buğday", 0.95)]), SETTINGS)
        result = analyze("su. Zeytin yaprağı özütü içerebilir.", {}, False, ["colyak"],
                         rules=load_rules(include_drafts=True), include_drafts=True, semantic=sm)
        self.assertEqual([(m.norm, x.method) for m, x in result.may_matched], [("zeytin yaprağı özütü", "semantic")])

    def test_without_a_semantic_matcher_method_a_is_unchanged(self):
        mentions, _, _ = split_label("şeker, zxqv şekerim")
        methods = [x.method for _, x in match_all(DICTIONARY, mentions)]
        self.assertEqual(methods, ["exact", "unknown"])

    def test_abstained_candidate_never_counts_as_a_rule_hit(self):
        """A rejected candidate must leave the mention unrecognised, not act like an ambiguous alias: here a
        rejected "wheat" candidate would otherwise turn coeliac into Uygun değil."""
        rows = load_rules(include_drafts=True)
        text = "su, zeytin yaprağı özütü"
        plain = analyze(text, {}, False, ["colyak"], rules=rows, include_drafts=True)
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat", "buğday", 0.5)]), SETTINGS)
        abstained = analyze(text, {}, False, ["colyak"], rules=rows, include_drafts=True, semantic=sm)
        self.assertEqual(abstained.matched[1][1].method, "abstain")
        self.assertEqual(abstained.results, plain.results)
        self.assertEqual(plain.results["colyak"]["sonuc"], "Doğrulanamadı")

    def test_a_semantic_match_never_grants_an_exemption(self):
        """Red lines 1 and 3: C5 may raise risk, never lower it. "nişasta şurubu (buğday)" → wheat glucose syrup by
        similarity must not suppress the wheat sub-ingredient the label names."""
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat-glucose-syrup", "wheat glucose syrup",
                                                                       0.95)]), SETTINGS)
        result = analyze("nişasta şurubu (buğday), su. Glutensiz.", {}, False, ["colyak"],
                         rules=load_rules(include_drafts=True), include_drafts=True, semantic=sm)
        self.assertEqual(result.matched[0][1].concept_id, "en:wheat-glucose-syrup")
        self.assertEqual(result.results["colyak"]["sonuc"], "Uygun değil")

    def test_a_semantic_match_to_an_exempt_concept_alone_cannot_clear_the_label(self):
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat-glucose-syrup", "wheat glucose syrup",
                                                                       0.95)]), SETTINGS)
        result = analyze("nişasta şurubu, su. Glutensiz.", {}, False, ["colyak"],
                         rules=load_rules(include_drafts=True), include_drafts=True, semantic=sm)
        self.assertEqual(result.results["colyak"]["sonuc"], "Doğrulanamadı")

    def test_a_semantic_match_below_an_exempt_concept_also_stays_uncertain(self):
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat-or-corn-dextrose", "dekstroz", 0.95)]),
                             SETTINGS)
        result = analyze("dekstroz şurubu, su. Glutensiz.", {}, False, ["colyak"],
                         rules=load_rules(include_drafts=True), include_drafts=True, semantic=sm)
        self.assertEqual(result.results["colyak"]["sonuc"], "Doğrulanamadı")

    def test_a_semantic_match_inside_both_target_and_exemption_is_a_hit(self):
        """With a rule whose exemption sits under its own target, the exemption is ignored for C5, not the target."""
        rows = load_rules(include_drafts=True)
        cel01 = next(r for r in rows if r["kural_id"] == "CEL-01")
        rows = [r for r in rows if r["kural_id"] != "CEL-01"] + [{**cel01, "hedef": "en:glucose-syrup",
                                                                  "muaf": "en:wheat-glucose-syrup"}]
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat-glucose-syrup", "wheat glucose syrup",
                                                                       0.95)]), SETTINGS)
        result = analyze("nişasta şurubu, su", {}, False, ["colyak"], rules=rows, include_drafts=True, semantic=sm)
        self.assertEqual(result.results["colyak"]["sonuc"], cel01["sonuc"])

    def test_a_semantic_match_never_clears_lexical_uncertainty(self):
        """C5 may add a risk hit but cannot turn "Doğrulanamadı" into "Engel bulunmadı": a mention the dictionary
        could not read stays uncertain whatever similarity says (decision on #26, red lines 1 and 3)."""
        rows = load_rules(include_drafts=True)
        text = "su, zeytin yaprağı özütü. Glutensiz."
        plain = analyze(text, {}, False, ["colyak"], rules=rows, include_drafts=True).results["colyak"]["sonuc"]
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit(SUGAR, "şeker", 0.95)]), SETTINGS)
        hybrid = analyze(text, {}, False, ["colyak"], rules=rows, include_drafts=True, semantic=sm)
        self.assertEqual(hybrid.matched[1][1].method, "semantic")
        self.assertEqual(plain, "Doğrulanamadı")
        self.assertEqual(hybrid.results["colyak"]["sonuc"], plain)

    def test_semantic_matches_alone_are_not_recognised_content(self):
        """D2: a label with no dictionary-recognised ingredient stays unverified even where a nutrient band would
        otherwise clear it; similarity does not count as recognising the label (control: "şeker" clears it)."""
        from rule_fixture import fixture_rules
        rows, low_salt = fixture_rules(), {"tuz_g_100": 0.01}
        known = analyze("şeker", low_salt, False, ["hipertansiyon"], rules=rows, include_drafts=True)
        self.assertEqual(known.results["hipertansiyon"]["sonuc"], "Engel bulunmadı")
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit(SUGAR, "şeker", 0.95)]), SETTINGS)
        only_c5 = analyze("zeytin yaprağı özütü", low_salt, False, ["hipertansiyon"], rules=rows, include_drafts=True,
                          semantic=sm)
        self.assertEqual(only_c5.results["hipertansiyon"]["sonuc"], "Doğrulanamadı")

    def test_hybrid_result_is_never_milder_than_method_a(self):
        """General guarantee: whatever the rule table looks like, B is at least as severe as A for every condition.
        A C5-only hit on a presence rule that answers Doğrulanamadı must not hide a default that answers Dikkat."""
        rows = load_rules(include_drafts=True)
        cel = [r for r in rows if r["durum"] == "colyak"]
        presence = {**next(r for r in cel if r["kural_turu"] == "varlik"), "kural_id": "T-01", "hedef": "en:sugar",
                    "muaf": "", "bagimlilik": "", "sonuc": "Doğrulanamadı"}
        default = {**next(r for r in cel if r["kural_turu"] == "varsayilan"), "kural_id": "T-02", "sonuc": "Dikkat"}
        table = [presence, default]
        text = "su, zeytin yaprağı özütü"
        plain = analyze(text, {}, False, ["colyak"], rules=table, include_drafts=True).results["colyak"]["sonuc"]
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit(SUGAR, "şeker", 0.95)]), SETTINGS)
        hybrid = analyze(text, {}, False, ["colyak"], rules=table, include_drafts=True, semantic=sm).results["colyak"]
        self.assertEqual(plain, "Dikkat")
        self.assertEqual(hybrid["sonuc"], "Dikkat")
        self.assertTrue(hybrid["kurallar"])

    def test_a_negated_claim_left_as_text_is_not_sent_to_c5(self):
        """"Glutensiz değil" is kept as uncertain text on purpose; C5 must not read it as the ingredient gluten."""
        embedder = FakeEmbedder()
        sm = SemanticMatcher(DICTIONARY, embedder, FakeIndex([Hit("en:gluten", "gluten", 0.95)]), SETTINGS)
        result = analyze("su, şeker. Glutensiz değil.", {}, False, ["colyak"], rules=load_rules(include_drafts=True),
                         include_drafts=True, semantic=sm)
        self.assertEqual([x.method for _, x in result.matched if "glutensiz" in _.norm], ["unknown"])
        self.assertEqual(embedder.calls, [])

    def test_an_abstained_may_contain_warning_keeps_the_condition_unverified(self):
        """D3 names abstain with ambiguous: a warning C5 could not settle must not let the label clear."""
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat", "buğday", 0.5)]), SETTINGS)
        result = analyze("su, şeker. Zeytin yaprağı özütü içerebilir. Glutensiz.", {}, False, ["colyak"],
                         rules=load_rules(include_drafts=True), include_drafts=True, semantic=sm)
        self.assertEqual(result.may_matched[0][1].method, "abstain")
        self.assertEqual(result.results["colyak"]["sonuc"], "Doğrulanamadı")

    def test_a_claim_fragment_inside_the_list_is_not_sent_to_c5(self):
        embedder = FakeEmbedder()
        sm = SemanticMatcher(DICTIONARY, embedder, FakeIndex([Hit("en:gluten", "gluten", 0.95)]), SETTINGS)
        analyze("su, glutensiz", {}, False, ["colyak"], rules=load_rules(include_drafts=True), include_drafts=True,
                semantic=sm)
        self.assertEqual(embedder.calls, [])

    def test_on_a_tie_the_hybrid_reasons_are_kept(self):
        """Same severity: show the rules C5's match fired too (06 reason contract); risk is unchanged."""
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat", "buğday", 0.95)]), SETTINGS)
        result = analyze("buğday unu, zeytin yaprağı özütü", {}, False, ["colyak"],
                         rules=load_rules(include_drafts=True), include_drafts=True, semantic=sm)
        reasons = [r for r in result.results["colyak"]["kurallar"] if r["kural_id"] == "CEL-01"]
        self.assertEqual(result.results["colyak"]["sonuc"], "Uygun değil")
        self.assertIn("zeytin yaprağı özütü", reasons[0]["neden"])

    def test_a_semantic_child_under_a_lexical_exemption_still_counts(self):
        """The exemption the label names covers its own source, not what C5 guesses a child to be."""
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat", "buğday", 0.95)]), SETTINGS)
        result = analyze("wheat glucose syrup (zeytin yaprağı özütü), su", {}, False, ["colyak"],
                         rules=load_rules(include_drafts=True), include_drafts=True, semantic=sm)
        self.assertEqual(result.results["colyak"]["sonuc"], "Uygun değil")

    def test_the_lexical_exemption_still_works(self):
        """Control: the same exemption reached by the dictionary (the label names it) is applied as before (D9)."""
        result = analyze("wheat glucose syrup (buğday), su. Glutensiz.", {}, False, ["colyak"],
                         rules=load_rules(include_drafts=True), include_drafts=True)
        self.assertNotEqual(result.results["colyak"]["sonuc"], "Uygun değil")

    def test_accepted_candidate_reaches_the_rule_table(self):
        rows = load_rules(include_drafts=True)
        sm = SemanticMatcher(DICTIONARY, FakeEmbedder(), FakeIndex([Hit("en:wheat", "buğday", 0.95)]), SETTINGS)
        result = analyze("su, zeytin yaprağı özütü", {}, False, ["colyak"], rules=rows, include_drafts=True, semantic=sm)
        self.assertEqual(result.results["colyak"]["sonuc"], "Uygun değil")


class CollectionTest(unittest.TestCase):
    def test_collection_name_follows_the_data_model(self):
        self.assertEqual(semantic.collection_name("labse", "0123abcd"), "aliases__labse__0123abcd")
        for model, sha in (("LaBSE/x", "0123abcd"), ("labse", "xyz"), ("", "0123abcd")):
            with self.subTest(model=model, sha=sha), self.assertRaises(ValueError):
                semantic.collection_name(model, sha)

    def test_point_id_is_a_stable_hash_of_concept_and_text(self):
        expected = uuid.UUID(hex=hashlib.sha1("en:sugar|şeker".encode("utf-8")).hexdigest()[:32])
        self.assertEqual(semantic.point_id("en:sugar", "şeker"), str(expected))

    def test_only_active_aliases_are_indexed(self):
        rows = semantic.active_alias_rows()
        texts = {(r["kavram_id"], r["metin"]) for r in rows}
        self.assertIn(("en:salt", "tuz"), texts)                         # OFF row
        self.assertNotIn(("en:emulsifier", "emülgatör"), texts)          # team draft, not yet reviewed twice
        with mock.patch.object(semantic, "_read_csv", side_effect=lambda p: (
                [{"kavram_id": "en:sugar", "metin": "şekerr", "dil": "tr", "iliski": "SAME_AS", "kaynak": "ekip",
                  "durum": "etkin", "onaylayan_1": "A", "onaylayan_2": "B"}]
                if p == config.team_aliases_path() else [])):
            self.assertEqual([r["metin"] for r in semantic.active_alias_rows()], ["şekerr"])

    def test_active_team_rows_need_two_different_reviewers(self):
        base = {"kavram_id": "en:sugar", "metin": "şekerr", "dil": "tr", "iliski": "SAME_AS", "kaynak": "ekip",
                "durum": "etkin"}
        for one, two in (("A", ""), ("", "B"), ("A", "A"), (" ", "B"), ("Hilal", "hilal")):
            row = {**base, "onaylayan_1": one, "onaylayan_2": two}
            with self.subTest(one=one, two=two), mock.patch.object(semantic, "_read_csv", side_effect=lambda p, row=row:
                                                                   [row] if p == config.team_aliases_path() else []):
                self.assertEqual(semantic.active_alias_rows(), [])

    def test_points_carry_the_payload_of_the_data_model(self):
        rows = [{"kavram_id": E330, "metin": "sitrik asit", "dil": "tr", "kaynak": "OFF"}]
        embedder = FakeEmbedder()
        points = semantic.alias_points(rows, embedder, DICTIONARY)
        self.assertEqual(points[0]["id"], semantic.point_id(E330, "sitrik asit"))
        self.assertEqual(points[0]["payload"], {"concept_id": E330, "alias_text": "sitrik asit", "lang": "tr",
                                                "concept_type": "katki_maddesi", "source_id": "OFF"})
        self.assertEqual(len(points[0]["vector"]), embedder.dimension)
        self.assertEqual(embedder.calls, [["sitrik asit"]])               # one batch, normalised alias text


class _Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class QdrantAdapterTest(unittest.TestCase):
    """REST calls of the adapter, checked without a server (the real server is the integration test below)."""

    def setUp(self):
        self.requests = []

    def opener(self, body):
        def open_(request, timeout):
            self.requests.append((request.get_method(), request.full_url, json.loads(request.data or b"null"), timeout))
            return _Response(json.dumps(body).encode("utf-8"))
        return open_

    def test_search_queries_the_collection_and_reads_payloads(self):
        body = {"result": {"points": [{"id": "x", "score": 0.91, "payload": {"concept_id": SUGAR, "alias_text": "şeker"}}]}}
        index = QdrantIndex("http://q:6333/", "aliases__m__0123abcd", timeout=0.3, opener=self.opener(body))
        self.assertEqual(index.search([0.1, 0.2], 5), [Hit(SUGAR, "şeker", 0.91)])
        method, url, payload, timeout = self.requests[0]
        self.assertEqual((method, url, timeout), ("POST", "http://q:6333/collections/aliases__m__0123abcd/points/query", 0.3))
        self.assertEqual(payload, {"query": [0.1, 0.2], "limit": 5, "with_payload": True, "params": {"exact": True}})

    def test_protocol_errors_count_as_unavailable(self):
        import http.client

        def broken(request, timeout):
            raise http.client.BadStatusLine("garbage")
        with self.assertRaises(OSError):
            QdrantIndex("http://q", "c", timeout=1, opener=broken).search([0.1], 5)

    def test_create_and_upsert(self):
        index = QdrantIndex("http://q:6333", "c", timeout=1, opener=self.opener({"result": True}))
        index.create(8)
        index.upsert([{"id": "i", "vector": [0.0] * 8, "payload": {}}])
        (m1, u1, p1, _), (m2, u2, p2, _) = self.requests
        self.assertEqual((m1, u1, p1), ("PUT", "http://q:6333/collections/c", {"vectors": {"size": 8, "distance": "Cosine"}}))
        self.assertEqual((m2, u2), ("PUT", "http://q:6333/collections/c/points?wait=true"))
        self.assertEqual(p2, {"points": [{"id": "i", "vector": [0.0] * 8, "payload": {}}]})

    def test_upsert_is_sent_in_bounded_batches(self):
        """10k aliases × 768 floats would exceed Qdrant's default request size in one body."""
        index = QdrantIndex("http://q", "c", timeout=1, opener=self.opener({"result": True}))
        points = [{"id": str(i), "vector": [0.0], "payload": {}} for i in range(2 * config.QDRANT_UPSERT_BATCH + 1)]
        index.upsert(points)
        sizes = [len(body["points"]) for _, _, body, _ in self.requests]
        self.assertEqual(sizes, [config.QDRANT_UPSERT_BATCH, config.QDRANT_UPSERT_BATCH, 1])

    def test_address_and_timeout_come_from_the_environment(self):
        with mock.patch.dict(os.environ, {"NUTRISCAN_QDRANT_URL": "http://elsewhere:7000",
                                          "NUTRISCAN_QDRANT_TIMEOUT_SECONDS": "0.25"}):
            self.assertEqual(config.qdrant_url(), "http://elsewhere:7000")
            self.assertEqual(config.qdrant_timeout_seconds(), 0.25)
        with mock.patch.dict(os.environ, {"NUTRISCAN_QDRANT_TIMEOUT_SECONDS": "0"}), self.assertRaises(ValueError):
            config.qdrant_timeout_seconds()


@unittest.skipUnless(os.environ.get("NUTRISCAN_QDRANT_URL"), "set NUTRISCAN_QDRANT_URL to a running Qdrant (infra/docker-compose.yml)")
class QdrantIntegrationTest(unittest.TestCase):
    """One round trip against a real Qdrant: build a throwaway collection, search it, accept by the C5 rule."""

    def test_round_trip(self):
        embedder = FakeEmbedder()
        name = semantic.collection_name("fake", uuid.uuid4().hex[:8])
        index = QdrantIndex(config.qdrant_url(), name, timeout=config.qdrant_timeout_seconds())
        rows = [{"kavram_id": SUGAR, "metin": "şeker", "dil": "tr", "kaynak": "test"},
                {"kavram_id": SALT, "metin": "tuz", "dil": "tr", "kaynak": "test"}]
        index.create(embedder.dimension)
        try:
            index.upsert(semantic.alias_points(rows, embedder, DICTIONARY))
            m = SemanticMatcher(DICTIONARY, embedder, index, SETTINGS).match("şeker")   # same text → cosine 1.0
            self.assertEqual((m.method, m.concept_id), ("semantic", SUGAR))
        finally:
            index.delete()


if __name__ == "__main__":
    unittest.main()
