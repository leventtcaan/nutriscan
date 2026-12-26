"""One self-contained page with at most 15 disputes: a cropped photo, two readings, one tap each."""
import base64
import json
import subprocess
import tempfile
from pathlib import Path

from .reading import distance, normalize

TEMPLATE = Path(__file__).resolve().parents[1] / "etiketleme" / "karar.html"


def html(asked, pictures):
    data = json.dumps([{**q, "resim": pictures[q["anahtar"]]} for q in asked], ensure_ascii=False).replace("<", "\\u003c")
    return TEMPLATE.read_text(encoding="utf-8").replace("/*SORULAR*/[]", data)


def _place(question, reading):
    """The strip of the photo to show, from the raw lines of a reader, which only aims the crop. None: the whole photo."""
    if question["tur"] != "kelime" or not reading:
        return None
    wanted = [normalize(question[x], folded=True).lower() for x in "ab" if len(question[x]) > 2]
    lines = [(min(distance(w, normalize(line["text"], folded=True).lower(), anywhere=True) / len(w) for w in wanted), line["box"])
             for line in reading["lines"]] if wanted else []
    score, box = min(lines, key=lambda pair: pair[0], default=(1, None))
    return box if score <= 0.34 else None


def picture(path, question, reading, width=1100):
    """The crop as a data: URL. Uses sips, which every Mac has."""
    with tempfile.TemporaryDirectory() as folder:
        out = Path(folder) / "x.jpg"
        command = ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "70"]
        if box := _place(question, reading):
            w, h = reading["width"], reading["height"]
            top, bottom = max(0, box["y"] - 0.05), min(1, box["y"] + box["height"] + 0.05)
            subprocess.run([*command, "-c", str(round((bottom - top) * h)), str(w), "--cropOffset", str(round(top * h)), "0", path, "--out", out],
                           check=True, capture_output=True)
            path = out
        subprocess.run([*command, "-Z", str(width), path, "--out", out], check=True, capture_output=True)
        return "data:image/jpeg;base64," + base64.b64encode(out.read_bytes()).decode()
