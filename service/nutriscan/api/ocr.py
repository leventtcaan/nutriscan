"""Transient Cloud Vision OCR for a demo on a private network."""
import asyncio
import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from ipaddress import IPv4Network, IPv6Network, ip_address, ip_network

import httpx

from .schemas import OcrBox, OcrLine, OcrResponse, OcrWord


OCR_PATH = "/v1/ocr"
MAX_OCR_BODY_BYTES = 8_000_000
_VISION_URL = "https://vision.googleapis.com/v1/images:annotate"
_VISION_TIMEOUT_SECONDS = 8
_LOCAL_NETWORKS = tuple(map(ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8",
                                         "fc00::/7", "::1/128")))


@dataclass(frozen=True)
class OcrSettings:
    api_key: str = field(repr=False)
    allowed_network: IPv4Network | IPv6Network
    rate_limit_per_minute: int

    @classmethod
    def from_env(cls, env: Mapping[str, str] = os.environ):
        key = env.get("GOOGLE_CLOUD_VISION_API_KEY", "").strip()
        cidr = env.get("NUTRISCAN_OCR_ALLOWED_NETWORK", "").strip()
        if not key and not cidr:
            return None
        if not key or any(character.isspace() for character in key) or not key.isascii() or not cidr:
            raise ValueError("OCR için geçerli bir Vision anahtarı ve özel ağ yapılandırması gerekir.")
        try:
            network = ip_network(cidr)
            rate = int(env.get("NUTRISCAN_OCR_RATE_LIMIT_PER_MINUTE", "10"))
        except ValueError:
            raise ValueError("OCR ağ veya hız sınırı yapılandırması geçersiz.") from None
        if not any(network.version == local.version and network.subnet_of(local) for local in _LOCAL_NETWORKS):
            raise ValueError("OCR ağı özel bir ağ veya loopback olmalıdır.")
        if rate < 1:
            raise ValueError("OCR hız sınırı pozitif olmalıdır.")
        return cls(key, network, rate)

    def permits(self, client: str) -> bool:
        try:
            return ip_address(client) in self.allowed_network
        except ValueError:
            return False


class VisionError(Exception):
    def __init__(self, status: int):
        super().__init__(f"Vision OCR failed ({status})")
        self.status = status


async def recognize_label(image_base64: str, api_key: str, *, transport: httpx.AsyncBaseTransport | None = None) -> OcrResponse:
    payload = {"requests": [{
        "image": {"content": image_base64},
        "features": [{"type": "DOCUMENT_TEXT_DETECTION"}],
    }]}
    try:
        async with asyncio.timeout(_VISION_TIMEOUT_SECONDS):
            async with httpx.AsyncClient(timeout=_VISION_TIMEOUT_SECONDS, transport=transport) as client:
                response = await client.post(_VISION_URL, json=payload, headers={"x-goog-api-key": api_key})
    except (TimeoutError, httpx.TimeoutException):
        raise VisionError(504) from None
    except httpx.RequestError:
        raise VisionError(502) from None

    if response.status_code == 429:
        raise VisionError(429)
    if not response.is_success:
        raise VisionError(502)
    try:
        body = response.json()
    except ValueError:
        raise VisionError(502) from None

    images = body.get("responses") if isinstance(body, dict) else None
    if not isinstance(images, list) or len(images) != 1 or not isinstance(images[0], dict):
        raise VisionError(502)
    result = images[0]
    if "error" in result:
        error = result["error"]
        raise VisionError(429 if isinstance(error, dict) and error.get("code") == 8 else 502)
    annotation = result.get("fullTextAnnotation", {})
    if not isinstance(annotation, dict) or not isinstance(annotation.get("text", ""), str):
        raise VisionError(502)
    try:
        return _structured_reading(annotation)
    except (AttributeError, KeyError, TypeError, ValueError, ZeroDivisionError, OverflowError):
        raise VisionError(502) from None


def _word_box(word, width, height):
    vertices = word["boundingBox"]["vertices"]
    if len(vertices) < 2:
        raise ValueError("Missing OCR coordinates")
    xs = [max(0, min(width, vertex.get("x", 0))) for vertex in vertices]
    ys = [max(0, min(height, vertex.get("y", 0))) for vertex in vertices]
    if min(xs) == max(xs) or min(ys) == max(ys):
        raise ValueError("Empty OCR box")
    return OcrBox(x=min(xs) / width, y=min(ys) / height,
                  width=(max(xs) - min(xs)) / width, height=(max(ys) - min(ys)) / height)


def _line(words: list[OcrWord], confidence: float) -> OcrLine:
    left = min(word.box.x for word in words)
    top = min(word.box.y for word in words)
    right = max(word.box.x + word.box.width for word in words)
    bottom = max(word.box.y + word.box.height for word in words)
    return OcrLine(text=" ".join(word.text for word in words), confidence=confidence,
                   box=OcrBox(x=left, y=top, width=right-left, height=bottom-top), words=words)


def _structured_reading(annotation: dict) -> OcrResponse:
    text = annotation.get("text", "")
    pages = annotation.get("pages", [])
    if not pages and not text.strip():
        return OcrResponse(text=text, width=0, height=0, lines=[])
    if len(pages) != 1:
        raise ValueError("Expected one photo")
    page = pages[0]
    width, height = page["width"], page["height"]
    if width <= 0 or height <= 0:
        raise ValueError("Invalid OCR dimensions")

    lines = []
    for block in page.get("blocks", []):
        for paragraph in block.get("paragraphs", []):
            words, confidence = [], 1.0
            for word in paragraph.get("words", []):
                symbols = word["symbols"]
                value = "".join(symbol["text"] for symbol in symbols)
                if not value or not value.strip():
                    continue
                end = symbols[-1].get("property", {}).get("detectedBreak", {}).get("type")
                if end == "HYPHEN" and not value.endswith("-"):
                    value += "-"
                words.append(OcrWord(text=value, box=_word_box(word, width, height)))
                confidence = min(confidence, word.get("confidence", 0.0))
                if end in ("LINE_BREAK", "EOL_SURE_SPACE", "HYPHEN"):
                    lines.append(_line(words, confidence))
                    words, confidence = [], 1.0
            if words:
                lines.append(_line(words, confidence))
    return OcrResponse(text=text, width=width, height=height, lines=lines)
