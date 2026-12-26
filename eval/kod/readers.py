"""Readings of the listed photos, one file per reader (<folder>/<reader>.json). What is stored is what the app sends to the
service: the phone's reading code (app/modules/label-ocr) followed by the phone's parser (parseReading.ts)."""
import hashlib
import json
import platform
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .labels import ROOT

READ = ROOT / "app/modules/label-ocr/scripts/read-label.sh"
PARSER = ROOT / "app/src/features/scan/parseReading.ts"
CODE = [ROOT / "app/modules/label-ocr/ios/LabelReader.swift", *sorted(PARSER.parent.glob("*.ts"))]


def load(folder):
    return {path.stem: json.loads(path.read_text(encoding="utf-8")) for path in sorted(Path(folder).glob("*.json"))}


def write(path, reader, environment, readings):
    data = {"okuyucu": reader, "ortam": environment, "okumalar": readings}
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def read_on_mac(photos):
    """(environment, readings, raw lines). Needs macOS with Xcode and Node 22.15+; reads a few groups side by side."""
    groups = [group for i in range(4) if (group := photos[i::4])]
    with ThreadPoolExecutor() as pool:
        raw = "".join(pool.map(lambda group: subprocess.run(
            [READ, *(ROOT / p["dosya"] for p in group)], check=True, capture_output=True, text=True).stdout, groups))
    parsed = subprocess.run(["node", "--no-warnings", Path(__file__).with_name("parse_reading.mjs"), PARSER], input=raw,
                            check=True, capture_output=True, text=True).stdout
    by_file = {row.pop("dosya"): row for row in map(json.loads, parsed.splitlines())}
    lines = {row["file"]: row for row in map(json.loads, raw.splitlines())}
    code = hashlib.sha256(b"".join(path.read_bytes() for path in CODE)).hexdigest()[:12]
    return f"macOS {platform.mac_ver()[0]}, okuma kodu {code}", {p["id"]: by_file[Path(p["dosya"]).name] for p in photos}, {
        p["id"]: lines[Path(p["dosya"]).name] for p in photos}


def from_simulator(path, photos, key="sim"):
    """The simulator dump: file name → key → {t: text, c: complete}; no t where no list was found. Photos it does not hold
    stay unmeasured."""
    dump = json.loads(Path(path).read_text(encoding="utf-8"))
    names = {Path(p["dosya"]).name: p["id"] for p in photos}
    return {names[file]: {"tur": "label", "metin": entry[key]["t"], "tam": entry[key]["c"]} if entry[key].get("t")
            else {"tur": entry[key].get("tur", "no_ingredients")} for file, entry in dump.items() if file in names and key in entry}
