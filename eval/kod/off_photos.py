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
MOST_BYTES, PAUSE = 150_000_000, 0.7                          # OFF allows 100 product reads a minute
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


def main(frame, out):
    rows = [json.loads(line) for path in sorted(Path(frame).glob("*.jsonl")) for line in path.open(encoding="utf-8")]
    with (ROOT / "tests" / "eslesme" / "off_etiketler.csv").open(encoding="utf-8") as file:
        used = {cell.removeprefix("off:") for row in csv.reader(file) for cell in row if cell.startswith("off:")}
    pools, taken, total, asked = draw(rows, used), [], 0, 0
    folder = Path(out) / "foto-off"
    folder.mkdir(parents=True, exist_ok=True)
    for name, quota in QUOTAS:
        got = 0
        for code in pools[name]:
            if got == quota or total > MOST_BYTES - 6_000_000 or asked >= 400:
                break
            time.sleep(PAUSE)
            asked += 1
            try:
                product = json.loads(fetch(f"https://world.openfoodfacts.org/api/v2/product/{code}?fields=images")).get("product") or {}
                url = photo_url(code, product.get("images"))
                data = fetch(url) if url else b""
            except OSError as error:                        # includes HTTP errors; the next product takes its place
                print(code, error)
                continue
            if not data.startswith(b"\xff\xd8"):
                continue
            (folder / f"{code}.jpg").write_bytes(data)
            got, total = got + 1, total + len(data)
            taken.append({"kod": code, "kategori": name, "foto": url, "sayfa": f"https://world.openfoodfacts.org/product/{code}", "lisans": "CC BY-SA"})
        print(f"{name}: {got}/{quota} (çerçevede {len(pools[name])})", flush=True)
    summary = {"tohum": SEED, "cerceve": len(rows), "cikarilan": len(used), "istek": asked, "bayt": total, "fotolar": taken}
    (Path(out) / "liste-off.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(len(taken), "fotoğraf,", round(total / 1e6), "MB")


if __name__ == "__main__":
    main(*sys.argv[1:])
