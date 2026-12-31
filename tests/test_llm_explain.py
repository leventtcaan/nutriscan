"""LLM explanation (#38, docs/tasarim/08-aciklama-katmani.md). No network: providers are fakes.

The LLM only rewords the structured result. Whatever it returns must pass the same guard as the templates; any failure,
timeout or refusal falls back to the template text. The provider never sees raw label text.
"""
import csv
import logging
import os
import threading
import time
import types
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest import mock

from api_fixtures import CONDITIONS_ROWS, DICTIONARY, DRAFT_ROWS, conditions_file, reviewed_rows
from fastapi.testclient import TestClient
from nutriscan.api import create_app
from nutriscan.explain import TemplateExplainer, vocabulary
from nutriscan.explain.llm import AnthropicProvider, LlmExplainer, LlmUnavailable, build_prompt

NAMES = {row["durum_id"]: row["ad_tr"] for row in CONDITIONS_ROWS}


class FakeProvider:
    name = "fake-model"

    def __init__(self, reply=None, error=None):
        self.reply, self.error, self.calls = reply, error, []

    def complete(self, system, user, timeout_s):
        self.calls.append((system, user, timeout_s))
        if self.error:
            raise self.error
        return self.reply


def results_for(c, text, conditions, nutrition=None):
    body = {"ingredients_text": text, "conditions": conditions}
    if nutrition:
        body["nutrition"] = nutrition
    r = c.post("/v1/analyses", json=body)
    assert r.status_code == 200, r.text
    return r.json()


class LlmExplainerTest(unittest.TestCase):
    def setUp(self):
        path = conditions_file()
        self.addCleanup(path.unlink)
        self.c = TestClient(create_app(rules=reviewed_rows(), conditions_path=path, dictionary=DICTIONARY, rate_limit_per_minute=0))
        self.body = results_for(self.c, "İçindekiler: buğday unu, şeker, qzsecretz.", ["colyak", "diyabet"],
                                {"basis": "per_100g", "sugars_g": 48})
        self.template = TemplateExplainer(NAMES, vocabulary=vocabulary(DICTIONARY))

    def explainer(self, provider):
        return LlmExplainer(provider, self.template, NAMES, vocabulary=vocabulary(DICTIONARY))

    def test_faithful_llm_text_is_used(self):
        reply = "Çölyak için Uygun değil: etikette buğday unu var. Diyabet için Dikkat: şekerler 48 g, düşük şeker sınırının üstünde."
        e = self.explainer(FakeProvider(reply)).explain(self.body["results"], mentions=self.body["mentions"])
        self.assertEqual((e.text_tr, e.generator, e.guard_passed), (reply, "llm", True))

    def test_guard_failure_falls_back_to_the_template(self):
        for reply in ("Çölyak için Engel bulunmadı. Diyabet için Dikkat.",            # contradicts the result
                      "Çölyak için Uygun değil. Diyabet için Dikkat; ürün güvenlidir.",  # banned word
                      "Çölyak için Uygun değil. Diyabet için Dikkat: şekerler 70 g.",    # invented number
                      "Diyabet için Dikkat: şekerler 48 g."):                             # coeliac warning dropped
            with self.subTest(reply=reply):
                e = self.explainer(FakeProvider(reply)).explain(self.body["results"], mentions=self.body["mentions"])
                self.assertEqual(e.generator, "template")
                self.assertNotEqual(e.text_tr, reply)

    def test_provider_failure_falls_back_to_the_template(self):
        for error in (TimeoutError("slow"), LlmUnavailable("refusal"), RuntimeError("boom")):
            with self.subTest(error=type(error).__name__):
                e = self.explainer(FakeProvider(error=error)).explain(self.body["results"], mentions=self.body["mentions"])
                self.assertEqual(e.generator, "template")

    def test_wall_clock_deadline(self):
        class Late(FakeProvider):
            def complete(self, system, user, timeout_s):
                time.sleep(0.5)
                return "Çölyak için Uygun değil: etikette buğday unu var. Diyabet için Dikkat: şekerler 48 g."
        explainer = LlmExplainer(Late(), self.template, NAMES, vocabulary=vocabulary(DICTIONARY), timeout_s=0.1)
        start = time.perf_counter()
        e = explainer.explain(self.body["results"], mentions=self.body["mentions"])
        self.assertLess(time.perf_counter() - start, 0.4)
        self.assertEqual(e.generator, "template")

    def test_a_question_nobody_waits_for_any_more_is_not_sent(self):
        """While all workers are busy, later questions wait in line; after their deadline they must not reach the provider."""
        go_on, asked = threading.Event(), []

        class Stuck(FakeProvider):
            def complete(self, system, user, timeout_s):
                asked.append(user)
                go_on.wait(20)
                return ""
        with ThreadPoolExecutor(1) as one, mock.patch("nutriscan.explain.llm._EXECUTOR", one):
            explainer = LlmExplainer(Stuck(), self.template, NAMES, vocabulary=vocabulary(DICTIONARY), timeout_s=0.1)
            for _ in range(3):
                self.assertEqual(explainer.explain(self.body["results"], mentions=self.body["mentions"]).generator, "template")
            go_on.set()
        self.assertEqual(len(asked), 1)

    def test_may_contain_is_not_presented_as_an_ingredient(self):
        body = results_for(self.c, "İçindekiler: şeker. Eser miktarda süt içerebilir.", ["laktoz_intoleransi"])
        _, user = build_prompt(body["results"], body["mentions"], NAMES)
        recognised = next(line for line in user.splitlines() if line.startswith("Tanınan içerikler"))
        self.assertNotIn("süt", recognised)
        self.assertIn("İçerebilir uyarısı: süt", user)
        reply = "Laktoz intoleransı için Dikkat: ürün süt içerir."
        e = self.explainer(FakeProvider(reply)).explain(body["results"], mentions=body["mentions"])
        self.assertEqual(e.generator, "template")

    def test_failures_make_the_provider_unavailable_until_it_answers(self):
        fake = FakeProvider(error=ConnectionError("down"))
        explainer = self.explainer(fake)
        self.assertEqual(explainer.status, "ok")
        explainer.explain(self.body["results"], mentions=self.body["mentions"])
        self.assertEqual(explainer.status, "unavailable")
        fake.error, fake.reply = None, "Çölyak için Engel bulunmadı."          # answers (guard fails, but it answered)
        explainer.explain(self.body["results"], mentions=self.body["mentions"])
        self.assertEqual(explainer.status, "ok")

    def test_two_second_budget_reaches_the_provider(self):
        fake = FakeProvider("x")
        self.explainer(fake).explain(self.body["results"], mentions=self.body["mentions"])
        self.assertEqual(fake.calls[0][2], 2.0)

    def test_prompt_carries_structured_fields_only(self):
        # 08 §2: no raw label text, no profile. Recognised concept names, outcome labels and reasons are allowed.
        system, user = build_prompt(self.body["results"], self.body["mentions"], NAMES)
        self.assertNotIn("qzsecretz", system + user)
        for expected in ("Çölyak", "Uygun değil", "Diyabet", "Dikkat", "buğday unu"):
            self.assertIn(expected, user)


    def test_unrecognised_text_in_a_deciding_reason_is_not_sent(self):
        # D3 decides lactose here and its reason quotes the unrecognised text; only its kind may reach the provider.
        body = results_for(self.c, "İçindekiler: şeker, qzsecretz.", ["laktoz_intoleransi"])
        self.assertEqual(body["results"][0]["outcome"], "UNVERIFIED")
        system, user = build_prompt(body["results"], body["mentions"], NAMES)
        self.assertNotIn("qzsecretz", system + user)

    def test_label_spelling_is_replaced_by_the_concept_name(self):
        body = results_for(self.c, "İçindekiler: Buğday Unu, şeker.", ["colyak"])
        _, user = build_prompt(body["results"], body["mentions"], NAMES)
        self.assertNotIn("Buğday Unu", user)          # as written on the label
        self.assertIn("buğday unu", user)             # the recognised concept's name


class AnthropicProviderTest(unittest.TestCase):
    """The request the adapter builds, against a stub client (no network, no key)."""

    def stub(self, stop_reason="end_turn", text="Metin."):
        sent = {}

        class Messages:
            def create(self, **kwargs):
                sent.update(kwargs)
                block = types.SimpleNamespace(type="text", text=text)
                return types.SimpleNamespace(stop_reason=stop_reason, content=[block])

        class Client:
            def __init__(self):
                self.beta = types.SimpleNamespace(messages=Messages())

            def with_options(self, **options):
                sent["options"] = options
                return self

        return Client(), sent

    def test_request_shape(self):
        client, sent = self.stub()
        out = AnthropicProvider(model="claude-opus-5-5", client=client).complete("sys", "user", timeout_s=2.0)
        self.assertEqual(out, "Metin.")
        self.assertEqual(sent["model"], "claude-opus-5-5")
        self.assertEqual(sent["system"], "sys")
        self.assertEqual(sent["messages"], [{"role": "user", "content": "user"}])
        self.assertEqual(sent["output_config"], {"effort": "low"})
        # No server-side model fallback: the text must come from the model named in versions.llm_model (FR-12);
        # a refusal falls back to the template instead.
        self.assertNotIn("fallbacks", sent)
        self.assertEqual(sent["options"], {"timeout": 2.0, "max_retries": 0})

    def test_truncated_answer_is_unavailable(self):
        client, _ = self.stub(stop_reason="max_tokens", text="Çölyak için Uygun değil: etikette")
        with self.assertRaises(LlmUnavailable):
            AnthropicProvider(model="claude-opus-5-5", client=client).complete("sys", "user", timeout_s=2.0)

    def test_sdk_payload_logging_is_silenced(self):
        client, _ = self.stub()
        logging.getLogger("anthropic").setLevel(logging.DEBUG)
        AnthropicProvider(model="claude-opus-5-5", client=client)
        for name in ("anthropic", "httpx", "httpx2", "httpcore"):
            self.assertGreaterEqual(logging.getLogger(name).getEffectiveLevel(), logging.WARNING, name)

    def test_refusal_is_unavailable(self):
        client, _ = self.stub(stop_reason="refusal", text="")
        with self.assertRaises(LlmUnavailable):
            AnthropicProvider(model="claude-opus-5-5", client=client).complete("sys", "user", timeout_s=2.0)


class DataAgreementTest(unittest.TestCase):
    """08 §2 / Ö-08: condition names are health data; the provider is used only under a declared no-retention agreement."""

    def test_provider_from_the_environment_needs_a_declared_agreement(self):
        path = conditions_file()
        self.addCleanup(path.unlink)
        env = {"NUTRISCAN_LLM_PROVIDER": "anthropic", "NUTRISCAN_LLM_API_KEY": "test-key-not-real",
               "NUTRISCAN_LLM_MODEL": "test-model"}
        # The SDK is an optional extra ([llm]) that CI does not install; a stand-in module keeps this test about the
        # agreement gate, not about whether the extra is present. No request is sent either way.
        created = []
        sdk = types.SimpleNamespace(Anthropic=lambda **kw: created.append(kw) or object())
        self.enterContext(mock.patch.dict("sys.modules", {"anthropic": sdk}))
        with mock.patch.dict("os.environ", env, clear=False):
            with self.assertRaises(RuntimeError) as ctx:
                create_app(rules=DRAFT_ROWS, conditions_path=path, dictionary=DICTIONARY, rate_limit_per_minute=0)
        self.assertIn("NUTRISCAN_LLM_DATA_AGREEMENT", str(ctx.exception))
        with mock.patch.dict("os.environ", {**env, "NUTRISCAN_LLM_DATA_AGREEMENT": "zdr: test"}, clear=False):
            app = create_app(rules=DRAFT_ROWS, conditions_path=path, dictionary=DICTIONARY, rate_limit_per_minute=0)
        self.assertEqual(TestClient(app).get("/healthz").json()["dependencies"]["llm"], "ok")
        self.assertEqual(created, [{"api_key": "test-key-not-real"}])   # refused once, built only after the agreement


class ModelNameTest(unittest.TestCase):
    """NFR-9 / Ö-08: no provider or model name is fixed in code; the deployment names the model."""

    def test_provider_needs_a_model_name_from_the_environment(self):
        path = conditions_file()
        self.addCleanup(path.unlink)
        sdk = types.SimpleNamespace(Anthropic=lambda **kw: object())
        self.enterContext(mock.patch.dict("sys.modules", {"anthropic": sdk}))
        env = {"NUTRISCAN_LLM_PROVIDER": "anthropic", "NUTRISCAN_LLM_DATA_AGREEMENT": "zdr: test"}
        with mock.patch.dict("os.environ", env, clear=False):
            os.environ.pop("NUTRISCAN_LLM_MODEL", None)
            with self.assertRaises(RuntimeError) as ctx:
                create_app(rules=DRAFT_ROWS, conditions_path=path, dictionary=DICTIONARY, rate_limit_per_minute=0)
        self.assertIn("NUTRISCAN_LLM_MODEL", str(ctx.exception))

    def test_adapter_has_no_default_model(self):
        with self.assertRaises(TypeError):
            AnthropicProvider(client=object())


class ApiLlmTest(unittest.TestCase):
    def client(self, provider):
        path = conditions_file()
        self.addCleanup(path.unlink)
        return TestClient(create_app(rules=reviewed_rows(), conditions_path=path, dictionary=DICTIONARY,
                                     rate_limit_per_minute=0, llm_provider=provider))

    def test_api_uses_the_llm_when_configured(self):
        reply = "Çölyak için Uygun değil: etikette buğday unu var."
        c = self.client(FakeProvider(reply))
        body = results_for(c, "İçindekiler: buğday unu.", ["colyak"])
        self.assertEqual((body["explanation"]["generator"], body["explanation"]["text_tr"]), ("llm", reply))
        self.assertEqual(body["versions"]["llm_model"], "fake-model")
        self.assertEqual(body["versions"]["explanation_prompt"], "aciklama_v1")
        self.assertEqual(c.get("/healthz").json()["dependencies"]["llm"], "ok")

    def test_explain_false_skips_the_llm(self):
        fake = FakeProvider("Çölyak için Uygun değil.")
        c = self.client(fake)
        r = c.post("/v1/analyses", json={"ingredients_text": "İçindekiler: buğday unu.", "conditions": ["colyak"], "explain": False})
        self.assertEqual(r.json()["explanation"]["generator"], "template")
        self.assertEqual(fake.calls, [])

    def test_without_a_provider_the_llm_is_disabled(self):
        path = conditions_file()
        self.addCleanup(path.unlink)
        c = TestClient(create_app(rules=DRAFT_ROWS, conditions_path=path, dictionary=DICTIONARY, rate_limit_per_minute=0))
        self.assertEqual(c.get("/healthz").json()["dependencies"]["llm"], "disabled")
        self.assertIsNone(c.get("/v1/version").json()["llm_model"])


if __name__ == "__main__":
    unittest.main()


class GuardReportTest(unittest.TestCase):
    """#38 'denetimden geçme oranı raporlu': pass rate, fallbacks and latency over a set of labels."""

    def test_report_counts_passes_fallbacks_and_latency(self):
        from nutriscan.explain.report import guard_report
        replies = iter(["Çölyak için Uygun değil: etikette buğday unu var.",      # passes
                        "Çölyak için Uygun değil; güvenlidir."])                 # banned word → template

        class Alternating(FakeProvider):
            def complete(self, system, user, timeout_s):
                return next(replies)

        path = conditions_file()
        self.addCleanup(path.unlink)
        labels = [{"icindekiler": "İçindekiler: buğday unu.", "sekerler_g_100": "48", "tuz_g_100": "", "sivi": "hayir"},
                  {"icindekiler": "İçindekiler: buğday unu."}]
        r = guard_report(Alternating(), labels, ["colyak"], rules=reviewed_rows(), conditions_path=path, dictionary=DICTIONARY)
        self.assertEqual((r["n"], r["llm_passed"], r["fell_back"]), (2, 1, 1))
        self.assertAlmostEqual(r["pass_rate"], 0.5)
        self.assertEqual(set(r["latency_ms"]), {"p50", "p90", "max"})
        self.assertEqual(r["model"], "fake-model")

    def test_more_conditions_than_one_request_takes(self):
        """The command measures every condition of the product table, and a request holds ten."""
        from nutriscan import config
        from nutriscan.explain.report import guard_report
        with config.conditions_path().open(encoding="utf-8", newline="") as file:
            conditions = [row["durum_id"] for row in csv.DictReader(file)]
        self.assertGreater(len(conditions), 10)
        r = guard_report(FakeProvider(""), [{"icindekiler": "Su."}], conditions, dictionary=DICTIONARY)
        self.assertEqual((r["n"], r["llm_passed"]), (2, 0))

    def test_report_sends_nutrition_and_basis(self):
        from nutriscan.explain.report import request_body
        body = request_body({"icindekiler": "x", "sekerler_g_100": "48", "tuz_g_100": "0,3", "sivi": "evet"}, ["diyabet"])
        self.assertEqual(body["nutrition"], {"basis": "per_100ml", "sugars_g": 48.0, "salt_g": 0.3})
        self.assertNotIn("nutrition", request_body({"icindekiler": "x"}, ["diyabet"]))
