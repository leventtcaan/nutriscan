import asyncio
import base64
import os
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient

from api_fixtures import DICTIONARY, conditions_file, reviewed_rows
from nutriscan.api import create_app
from nutriscan.api.ocr import OcrSettings, VisionError, recognize_label

IMAGE = base64.b64encode(b"\xff\xd8\xffphoto").decode("ascii")
READING = {"text": "İçindekiler: şeker", "width": 200, "height": 100, "lines": []}
ENV = {"GOOGLE_CLOUD_VISION_API_KEY": "test-key", "NUTRISCAN_OCR_ALLOWED_NETWORK": "192.168.5.0/24",
       "NUTRISCAN_OCR_RATE_LIMIT_PER_MINUTE": "1"}


class OcrTest(unittest.TestCase):
    def setUp(self):
        path = conditions_file()
        self.addCleanup(path.unlink)
        self.options = {"rules": reviewed_rows(), "conditions_path": path, "dictionary": DICTIONARY}
        app = create_app(**self.options, ocr_settings=OcrSettings.from_env(ENV))
        self.app = app
        self.client = TestClient(app, base_url="https://testserver", client=("192.168.5.8", 50000))
        self.addCleanup(self.client.close)
        patcher = patch("nutriscan.api.app.recognize_label", new_callable=AsyncMock, return_value=READING)
        self.read = patcher.start()
        self.addCleanup(patcher.stop)

    def test_uses_own_limit_and_never_forwards_the_profile(self):
        url = "/v1/ocr"
        big = base64.b64encode(b"\xff\xd8\xff" + b"a" * 70_000).decode("ascii")
        response = self.client.post(url, json={"image_base64": big})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), READING)
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.read.assert_awaited_once_with(big, "test-key")
        self.assertEqual(self.client.post(url, json={"image_base64": IMAGE}).status_code, 429)
        self.assertEqual(self.client.post("/v1/analyses", content=b"a" * 70_000).status_code, 413)

    def test_refuses_outside_network_and_cleartext(self):
        for address, origin in (("192.168.6.8", "https://testserver"), ("192.168.5.8", "http://testserver")):
            with TestClient(self.app, base_url=origin, client=(address, 50000)) as outside:
                self.assertEqual(outside.post("/v1/ocr", json={"image_base64": IMAGE}).status_code, 403)
        self.read.assert_not_awaited()

    def test_invalid_body_never_reaches_vision(self):
        for body in ({"image_base64": "not jpeg"}, {"image_base64": IMAGE, "conditions": ["diyabet"]}):
            with TestClient(self.app, base_url="https://testserver",
                            client=(f"192.168.5.{len(body) + 8}", 50000)) as client:
                self.assertEqual(client.post("/v1/ocr", json=body).status_code, 422)
        self.read.assert_not_awaited()

    def test_vision_timeout_returns_a_sanitized_problem(self):
        self.read.side_effect = VisionError(504)
        response = self.client.post("/v1/ocr", json={"image_base64": IMAGE})
        self.assertEqual(response.status_code, 504)
        self.assertNotIn("test-key", response.text)

    def test_unconfigured_ocr_does_not_call_google(self):
        with patch.dict(os.environ, {"GOOGLE_CLOUD_VISION_API_KEY": "", "NUTRISCAN_OCR_ALLOWED_NETWORK": ""}):
            with TestClient(create_app(**self.options), base_url="https://testserver") as off:
                self.assertEqual(off.post("/v1/ocr", json={"image_base64": IMAGE}).status_code, 503)
        self.read.assert_not_awaited()


class VisionReadingTest(unittest.TestCase):
    def test_groups_words_into_lines_and_normalizes_boxes(self):
        def word(text, x, bottom, line_end=False):
            return {
                "boundingBox": {"vertices": [{"x": x, "y": bottom - 10}, {"x": x + 20, "y": bottom}]},
                "confidence": 0.9,
                "symbols": [{"text": text, "property": {"detectedBreak": {"type": "LINE_BREAK" if line_end else "SPACE"}}}],
            }

        annotation = {"text": "İçindekiler: şeker\nSüt içerebilir.", "pages": [{
            "width": 200, "height": 100, "blocks": [{"paragraphs": [{"words": [
                word("İçindekiler:", 10, 20), word("şeker", 40, 20, True),
                word("Süt", 10, 40), word("içerebilir.", 40, 40, True),
            ]}]}],
        }]}

        def respond(request):
            self.assertEqual(request.headers["x-goog-api-key"], "test-key")
            self.assertIn(b"DOCUMENT_TEXT_DETECTION", request.content)
            return httpx.Response(200, json={"responses": [{"fullTextAnnotation": annotation}]})

        result = asyncio.run(recognize_label(IMAGE, "test-key", transport=httpx.MockTransport(respond)))
        self.assertEqual([line.text for line in result.lines], ["İçindekiler: şeker", "Süt içerebilir."])
        for name, expected in {"x": .05, "y": .1, "width": .25, "height": .1}.items():
            self.assertAlmostEqual(getattr(result.lines[0].box, name), expected)
        self.assertEqual(result.lines[0].confidence, .9)

    def test_empty_and_provider_errors_are_distinct(self):
        empty = httpx.MockTransport(lambda _: httpx.Response(200, json={"responses": [{}]}))
        self.assertEqual(asyncio.run(recognize_label(IMAGE, "test-key", transport=empty)).lines, [])
        limit = httpx.MockTransport(lambda _: httpx.Response(200, json={"responses": [{"error": {"code": 8}}]}))
        with self.assertRaises(VisionError) as error:
            asyncio.run(recognize_label(IMAGE, "test-key", transport=limit))
        self.assertEqual(error.exception.status, 429)
