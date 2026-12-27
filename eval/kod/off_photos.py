"""Draw the Open Food Facts photo set (onkayit-uctan-uca.md §5) and download it to a git-ignored folder.

    python -m eval.kod.off_photos <folder with the export's *.jsonl rows> <output folder>

The frame is the Türkiye part of the official export; one product request per candidate finds its Turkish ingredients
photo. Photos are CC BY-SA (https://world.openfoodfacts.org/terms-of-use): liste-off.json keeps each source page.
"""
import csv
import json
import random
import re
import sys
import time
import urllib.request
from pathlib import Path

from .labels import ROOT

SEED = 20261227
AGENT = {"User-Agent": "label-research/0.1"}                 # generic on purpose: nothing about us is sent
MOST_BYTES = 150_000_000
PAUSE, COOL_DOWN = 5, 120         # seconds; OFF allows 15 product reads a minute (openfoodfacts.github.io/openfoodfacts-server/api)
# In this order, so that "çikolatalı gofret" is a wafer and a gluten-free biscuit is gluten-free.
QUOTAS = (("glutensiz", 8), ("gofret", 8), ("bisküvi/kek", 12), ("makarna", 6), ("un", 4), ("çikolata", 10), ("süt ürünü", 12))
TAGS = {"gofret": r"wafer|gofret", "bisküvi/kek": r"biscuit|cookie|cake|cracker", "makarna": r"pasta", "un": r"(^|-)flours?($|-)",
        "çikolata": r"chocolate", "süt ürünü": r"dair|milk|chees|yogurt"}
NOT_DAIRY = r"plant-based|substitute|coconut-milk"


def category(row):
    text = json.dumps([row.get("product_name"), row.get("ingredients_text")], ensure_ascii=False).lower()
    if re.search(r"gl[uü]ten ?siz|gluten.?free", text):
        return "glutensiz"
    tags = [tag.split(":")[-1].lower() for tag in row.get("categories_tags") or []]
    for name, _ in QUOTAS[1:]:
        if any(re.search(TAGS[name], tag) for tag in tags) and not (name == "süt ürünü" and any(re.search(NOT_DAIRY, t) for t in tags)):
            return name
    return None


def draw(rows, excluded):
    """Category → codes in random order. Sorted first, so the order depends on the seed and the frame only."""
    pools = {name: [] for name, _ in QUOTAS}
    for code, row in sorted({row["code"]: row for row in rows}.items()):
        if code not in excluded and re.fullmatch(r"\d{8,14}", code) and (name := category(row)):
            pools[name].append(code)
    rng = random.Random(SEED)
    for codes in pools.values():
        rng.shuffle(codes)
    return pools


def photo_url(code, images):
    """The full-size photo chosen as the Turkish ingredients photo, or None."""
    chosen = (images or {}).get("ingredients_tr") or (((images or {}).get("selected") or {}).get("ingredients") or {}).get("tr")
    if not chosen or not chosen.get("rev"):
        return None
    padded = code.zfill(13)
    folder = "/".join([padded[:3], padded[3:6], padded[6:9], padded[9:]])
    return f"https://images.openfoodfacts.org/images/products/{folder}/ingredients_tr.{chosen['rev']}.full.jpg"


def fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60) as response:
        return response.read()


def product_images(code, cache, get=fetch, sleep=time.sleep):
    """The product's photo table. A refused request (429, a gateway error, a timeout) is repeated once after a long wait and then ends the run: going on
    to the next product would load the site and make the sample depend on the rate limit instead of the seed."""
    if code not in cache:
        for attempt in (1, 2):
            sleep(PAUSE)
            try:
                product = json.loads(get(f"https://world.openfoodfacts.org/api/v2/product/{code}?fields=images")).get("product") or {}
                cache[code] = {k: v for k, v in (product.get("images") or {}).items() if k == "ingredients_tr" or k == "selected"}
                break
            except OSError as error:                         # HTTP errors and timeouts
                status = getattr(error, "code", None)
                if status == 404:
                    cache[code] = {}
                    break
                if status not in (None, 429, 502, 503, 504) or attempt == 2:
                    raise
                sleep(COOL_DOWN)
    return cache[code]


def main(frame, out):
    rows = [json.loads(line) for path in sorted(Path(frame).glob("*.jsonl")) for line in path.open(encoding="utf-8")]
    with (ROOT / "tests" / "eslesme" / "off_etiketler.csv").open(encoding="utf-8") as file:
        used = {cell.removeprefix("off:") for row in csv.reader(file) for cell in row if cell.startswith("off:")}
    pools, taken, total = draw(rows, used), [], 0
    folder = Path(out) / "foto-off"
    folder.mkdir(parents=True, exist_ok=True)
    store = Path(out) / "off-yanitlar.json"                   # an interrupted run asks nothing twice
    cache = json.loads(store.read_text(encoding="utf-8")) if store.exists() else {}
    for name, quota in QUOTAS:
        got = 0
        for code in pools[name]:
            if got == quota or total > MOST_BYTES - 6_000_000:
                break
            known = code in cache
            url = photo_url(code, product_images(code, cache))
            if not known:
                store.write_text(json.dumps(cache), encoding="utf-8")
            path = folder / f"{code}.jpg"
            data = b"" if not url else path.read_bytes() if path.exists() else fetch(url)
            if not data.startswith(b"\xff\xd8"):
                continue
            path.write_bytes(data)
            got, total = got + 1, total + len(data)
            taken.append({"kod": code, "kategori": name, "foto": url, "sayfa": f"https://world.openfoodfacts.org/product/{code}", "lisans": "CC BY-SA"})
        print(f"{name}: {got}/{quota} (çerçevede {len(pools[name])})", flush=True)
    summary = {"tohum": SEED, "cerceve": len(rows), "cikarilan": len(used), "istek": len(cache), "bayt": total, "fotolar": taken}
    for path in folder.glob("*.jpg"):                        # a file of an earlier draw is not part of this one
        if path.stem not in {photo["kod"] for photo in taken}:
            path.unlink()
    (Path(out) / "liste-off.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(len(taken), "fotoğraf,", round(total / 1e6), "MB")


if __name__ == "__main__":
    main(*sys.argv[1:])
