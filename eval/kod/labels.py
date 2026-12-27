"""The photo list, two people's blind answers, their agreement, and the reference they settle on."""
import difflib
import hashlib
import json
import re
from pathlib import Path

from . import metrics
from .agreement import cohen_kappa

ROOT = Path(__file__).resolve().parents[2]
PHOTO_LIST = ROOT / "eval" / "etiketleme" / "fotolar.js"
PREFIX = "window.FOTOLAR = "                                     # a script, not JSON: a page opened from disk cannot fetch
SETS = ("gelistirme", "saha")
ELIGIBILITY = ("girer", "gida_degil", "liste_yok", "okunmuyor")
REQUIRED = ("colyak", "laktoz_intoleransi")
OPTIONAL = ("sulfit_hassasiyeti",)
IMAGES = {".jpg", ".jpeg", ".png"}


# ---- Photos ----

def load_photos(path=PHOTO_LIST):
    return json.JSONDecoder().raw_decode(Path(path).read_text(encoding="utf-8").removeprefix(PREFIX))[0]


def write_photos(photos, path=PHOTO_LIST):
    rows = ",\n".join("  " + json.dumps(photo, ensure_ascii=False) for photo in photos)
    Path(path).write_text(f'{PREFIX}[\n{rows}\n];\nwindow.LISTE = "{list_hash(photos)}";\n', encoding="utf-8")


def list_hash(photos):
    """Ties an answer file to the exact pictures it was written for."""
    return hashlib.sha256("".join(f"{p['id']}:{p['sha256']}\n" for p in photos).encode()).hexdigest()[:16]


def add_photos(photos, folder):
    """Field photos: one folder per package, any number of photos in it."""
    photos, known = list(photos), {p["id"] for p in photos}
    for path in sorted(Path(folder).resolve().glob("*/*")):
        if path.suffix.lower() == ".heic":
            raise ValueError(f"{path}: HEIC tarayıcıda açılmaz, JPEG'e çevirin")
        if path.suffix.lower() not in IMAGES:
            continue
        photo = {"id": f"{path.parent.name}-{path.stem}", "dosya": path.relative_to(ROOT).as_posix(), "paket": path.parent.name,
                 "kume": "saha", "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
        if photo["id"] in known:
            raise ValueError(f"{photo['id']}: listede zaten var")
        known.add(photo["id"])
        photos.append(photo)
    return photos


# ---- One person's answers ----

def check(answers, photos):
    who = answers.get("etiketleyen", "").strip()
    if not who:
        raise ValueError("etiketleyen adı yok")
    if answers.get("liste") != list_hash(photos):
        raise ValueError(f"{who}: cevaplar başka bir fotoğraf listesi için yazılmış (liste karması farklı)")
    for photo in photos:
        entry, where = answers["cevaplar"].get(photo["id"]), f"{who}, {photo['id']}"
        if not entry or entry.get("uygunluk") not in ELIGIBILITY:
            raise ValueError(f"{where}: fotoğraf cevaplanmamış")
        if entry["uygunluk"] != "girer":
            continue
        if not entry.get("metin", "").strip():
            raise ValueError(f"{where}: metin boş")
        for condition in REQUIRED:
            if condition not in entry.get("durumlar", {}):
                raise ValueError(f"{where}: {condition} cevaplanmamış")
        for condition, given in entry["durumlar"].items():
            if condition not in REQUIRED + OPTIONAL or given["sonuc"] not in metrics.SEVERITY:
                raise ValueError(f"{where}: geçersiz cevap {condition} = {given['sonuc']!r}")
    return who


# ---- Comparing two people ----

def _kappa(pairs):
    """Without a second category there is no chance agreement to correct for, so kappa says nothing: None."""
    pairs = list(pairs)
    kappa = cohen_kappa(pairs) if len({label for pair in pairs for label in pair}) > 1 else None
    return {"n": len(pairs), "ayni": sum(a == b for a, b in pairs), "kappa": kappa}


def _tokens(text):
    return re.findall(r"[^\s]+|\n", "\n".join(line.strip() for line in text.strip().splitlines() if line.strip()))


def _join(tokens):
    return re.sub(r" ?\n ?", "\n", " ".join(tokens))


def _text_parts(a, b):
    """Agreed text as strings; each difference as {"a", "b", "karar"}. A different line break alone is not a difference."""
    a, b, parts = _tokens(a), _tokens(b), []
    for kind, i, j, k, l in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        ours, theirs = a[i:j], b[k:l]
        if kind == "equal" or [t for t in ours if t != "\n"] == [t for t in theirs if t != "\n"]:
            parts.append(_join(ours))
        else:
            # The line ends around a difference are not in question; without them a line would look skipped later.
            parts += ["\n" * (ours[:1] == ["\n"]), {"a": _join(ours).strip(), "b": _join(theirs).strip(), "karar": None},
                      "\n" * (ours[-1:] == ["\n"] and len(ours) > 1)]
    return [part for part in parts if part != ""]


def compare(first, second, photos):
    """The record two people settle on together. Agreement is computed here, before any decision (09 §3)."""
    names = check(first, photos), check(second, photos)
    if _name(names[0]) == _name(names[1]):
        raise ValueError(f"iki dosya da aynı kişinin: {names[0]}")
    entries, kappa_pairs, eligibility = {}, {}, []
    for photo in photos:
        a, b = first["cevaplar"][photo["id"]], second["cevaplar"][photo["id"]]
        eligibility.append((a["uygunluk"], b["uygunluk"]))
        entry = entries[photo["id"]] = {"uygunluk": {
            "a": a["uygunluk"], "b": b["uygunluk"], "karar": a["uygunluk"] if a["uygunluk"] == b["uygunluk"] else None}}
        if "girer" not in eligibility[-1]:
            continue
        entry["zor"] = bool(a.get("zor") or b.get("zor"))
        entry["notlar"] = [n for n in (a.get("not"), b.get("not")) if n]
        entry["metin"] = _text_parts(a.get("metin", ""), b.get("metin", ""))
        entry["durumlar"] = {}
        both = eligibility[-1] == ("girer", "girer")
        for condition in REQUIRED + OPTIONAL:
            ours, theirs = (x.get("durumlar", {}).get(condition) for x in (a, b))
            if (condition in OPTIONAL or both) and not (ours and theirs):
                continue
            same = both and ours["sonuc"] == theirs["sonuc"]
            entry["durumlar"][condition] = {"a": ours, "b": theirs, "karar": ours["sonuc"] if same else None, "gerekce": ""}
            if both:
                kappa_pairs.setdefault(condition, []).append((ours["sonuc"], theirs["sonuc"]))
    return {"surum": 1, "etiketleyenler": list(names), "liste": list_hash(photos),
            "uzlasma_oncesi": {"uygunluk": _kappa(eligibility),
                               "durumlar": {condition: _kappa(pairs) for condition, pairs in kappa_pairs.items()}},
            "fotolar": entries}


def _name(name):
    return " ".join(name.replace("İ", "i").replace("I", "ı").lower().split())


def open_items(record):
    """What the two people still have to settle, one line each."""
    items = []
    for id, entry in record["fotolar"].items():
        choice = entry["uygunluk"]
        if choice["karar"] not in ELIGIBILITY:
            items.append(f"{id} uygunluk: {choice['a']!r} / {choice['b']!r}")
        if choice["karar"] != "girer":
            continue
        items += [f"{id} metin: {part['a']!r} / {part['b']!r}" for part in entry["metin"]
                  if isinstance(part, dict) and part["karar"] is None]
        for condition, given in entry["durumlar"].items():
            a, b = ((given[x] or {}).get("sonuc") for x in "ab")
            if given["karar"] not in metrics.SEVERITY:
                items.append(f"{id} {condition}: {a!r} / {b!r}")
            elif a != b and not given["gerekce"].strip():
                items.append(f"{id} {condition}: gerekçe yazılmamış")
    return items


def finalize(record):
    if waiting := open_items(record):
        raise ValueError("uzlaşma bitmedi:\n" + "\n".join(waiting))
    photos = {}
    for id, entry in record["fotolar"].items():
        photos[id] = {"uygunluk": entry["uygunluk"]["karar"]}
        if entry["uygunluk"]["karar"] != "girer":
            continue
        text = _join(part["karar"] if isinstance(part, dict) else part for part in entry["metin"])
        if not text.strip():
            raise ValueError(f"{id}: ölçüme giren fotoğrafın metni boş")
        conditions = {}
        for condition, given in entry["durumlar"].items():
            agreed = (given["a"] or {}).get("sonuc") == (given["b"] or {}).get("sonuc")
            conditions[condition] = {"sonuc": given["karar"], "yol": "uyum" if agreed else "uzlasma", "gerekce": given["gerekce"]}
        photos[id].update(metin=_join(_tokens(text)), zor=entry["zor"], durumlar=conditions)
    return {**record, "fotolar": photos}
