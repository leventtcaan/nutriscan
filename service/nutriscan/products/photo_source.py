"""The photos of the packages in the Open Food Facts image dataset (data/kaynaklar.md: off-turkiye-foto).

Not from the website: OFF asks clients that need more than ten images to use this open bucket. For every photo it also
holds the words Google's text recognition read on it. We download only those words and one small picture of the front;
nothing is recognised here and no photo is kept in full size."""
import gzip
import http.client
import io
import json
import pathlib
import threading
import time
import zlib
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

from .off_source import USER_AGENT, _write

HOST = "openfoodfacts-images.s3.eu-west-3.amazonaws.com"
KEYS = "data_keys.gz"
WORKERS, ATTEMPTS = 16, 3
FRONT_PIXELS, FRONT_QUALITY = 320, 72
_CHUNK = 1 << 22


def folder_of(barcode):
    """The bucket's own layout: 8690504012345 → 869/050/401/2345."""
    code = barcode.zfill(13)
    return f"{code[:3]}/{code[3:6]}/{code[6:9]}/{code[9:]}"


class Bucket:
    def __init__(self, sleep=time.sleep):
        self._local, self._sleep = threading.local(), sleep

    def _open(self, path):
        connection = http.client.HTTPSConnection(HOST, timeout=30)
        connection.request("GET", f"/data/{path}", headers={"User-Agent": USER_AGENT})
        return connection, connection.getresponse()

    def get(self, path):
        """The file, or None when the bucket does not have it. The bucket follows the website once a month."""
        error = None
        for attempt in range(ATTEMPTS):
            if attempt:
                self._sleep(2 ** attempt)
            try:
                if not hasattr(self._local, "connection"):
                    self._local.connection = http.client.HTTPSConnection(HOST, timeout=30)
                self._local.connection.request("GET", f"/data/{path}", headers={"User-Agent": USER_AGENT})
                response = self._local.connection.getresponse()
                body = response.read()
                if response.status == 200:
                    return body
                if response.status in (403, 404):
                    return None
                error = OSError(f"{HOST} answered {response.status}")
            except (OSError, http.client.HTTPException) as exc:
                error = exc
            self._local.__dict__.pop("connection", None)
        raise error

    def lines(self, path):
        """The lines of a large gzip file, unpacked while it arrives."""
        connection, response = self._open(path)
        if response.status != 200:
            raise OSError(f"{HOST} answered {response.status}")
        unpack, rest = zlib.decompressobj(31), b""
        while chunk := response.read(_CHUNK):
            *lines, rest = (rest + unpack.decompress(chunk)).split(b"\n")
            yield from lines
        connection.close()
        if rest:
            yield rest


def words(body):
    """The text of one recognition result."""
    try:
        data = json.loads(gzip.decompress(body) if body[:2] == b"\x1f\x8b" else body)
    except (ValueError, OSError, EOFError):          # a few files in the bucket are cut off or empty
        return ""
    first = (data.get("responses") or [{}])[0]
    return ((first.get("fullTextAnnotation") or {}).get("text") or "").replace("\0", " ")


def small(body):
    """A small upright JPEG without the photo's metadata (place, camera, time)."""
    from PIL import Image, ImageOps

    with Image.open(io.BytesIO(body)) as image:
        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail((FRONT_PIXELS, FRONT_PIXELS))
        out = io.BytesIO()
        image.save(out, "JPEG", quality=FRONT_QUALITY, optimize=True)
    return out.getvalue()


def fetch(folder, fronts, bucket=None, report=print):
    """Download into `folder`, one JSON and one JPEG per product. A finished product is not requested again.

    `fronts`: {barcode: number of the photo that shows the front, or None}."""
    bucket, folder = bucket or Bucket(), pathlib.Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    left = {folder_of(barcode): barcode for barcode in fronts if not (folder / f"{barcode}.json").is_file()}
    if not left:
        return
    files = defaultdict(set)
    for line in bucket.lines(KEYS):
        place, _, name = line.decode("ascii", "ignore").strip().removeprefix("data/").rpartition("/")
        if place in left:
            files[left[place]].add(name)
    report(f"{len(files):,} of {len(left):,} products have photos")

    def save(barcode):
        place = folder_of(barcode)
        texts = [words(body) for name in sorted(files[barcode]) if name.endswith(".json.gz") and (body := bucket.get(f"{place}/{name}"))]
        front = f"{fronts[barcode]}.400.jpg"
        if front in files[barcode] and (body := bucket.get(f"{place}/{front}")):
            try:
                _write(folder / f"{barcode}.jpg", small(body))
            except OSError:                       # a broken picture: the product simply has none
                pass
        _write(folder / f"{barcode}.json", json.dumps([text for text in texts if text.strip()], ensure_ascii=False).encode())

    with ThreadPoolExecutor(WORKERS) as pool:
        for done, _ in enumerate(pool.map(save, sorted(files)), 1):
            if done % 1000 == 0:
                report(f"{done:,}/{len(files):,} products")


def records(folder):
    """(barcode, texts, front picture or None) of every downloaded product."""
    for path in sorted(pathlib.Path(folder).glob("*.json")):
        picture = path.with_suffix(".jpg")
        yield path.stem, json.loads(path.read_text(encoding="utf-8")), picture.read_bytes() if picture.is_file() else None
