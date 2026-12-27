"""Two models label the same photos without seeing each other or any reading. What they agree on is the reference; the
rest is left out, and the part that matters most goes to one person (onkayit-uctan-uca.md §4)."""
import difflib
import hashlib
import re
from pathlib import Path

from . import metrics
from .agreement import cohen_kappa
from .reading import normalize

ROOT = Path(__file__).resolve().parents[2]
SETS = ("gelistirme", "off", "off-gorulmus", "saha")
ELIGIBILITY = ("girer", "gida_degil", "liste_yok", "okunmuyor")
CONDITIONS = ("colyak", "laktoz_intoleransi")
MOST_QUESTIONS = 15
IMAGES = {".jpg", ".jpeg", ".png"}
# A dispute about one of these words can change an outcome; compared without Turkish letters.
CRITICAL = re.compile(r"sut|bugday|arpa|cavdar|yulaf|malt|gluten|lakto|peynir|krema|yogurt|tereyag|kazein|icerebilir|icerir|icermez|eser|iz mikt")


# ---- Photos ----

def list_folder(folder, kume):
    """A photo directly in the folder is a package of its own; photos in a sub-folder belong to one package."""
    folder, photos = Path(folder).resolve(), []
    for path in sorted([*folder.glob("*"), *folder.glob("*/*")]):
        if path.suffix.lower() == ".heic":
            raise ValueError(f"{path}: HEIC tarayıcıda açılmaz, JPEG'e çevirin")
        if path.suffix.lower() not in IMAGES:
            continue
        package = path.stem if path.parent == folder else path.parent.name
        photos.append({"id": path.stem if path.parent == folder else f"{package}-{path.stem}", "dosya": str(path), "paket": package,
                       "kume": kume, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    return photos


# ---- Labels ----

def check(answers, photos):
    who = answers["etiketleyen"]
    for photo in photos:
        entry, where = answers["cevaplar"].get(photo["id"]), f"{who}, {photo['id']}"
        if not entry or entry.get("uygunluk") not in ELIGIBILITY:
            raise ValueError(f"{where}: fotoğraf cevaplanmamış")
        if entry["uygunluk"] != "girer":
            continue
        if not entry.get("metin", "").strip():
            raise ValueError(f"{where}: metin boş")
        for condition in CONDITIONS:
            outcome = entry.get("durumlar", {}).get(condition, {}).get("sonuc")
            if outcome not in metrics.SEVERITY:
                raise ValueError(f"{where}: geçersiz cevap {condition} = {outcome!r}")
    return who


def _kappa(pairs):
    """Without a second category there is no chance agreement to correct for, so kappa says nothing: None."""
    kappa = cohen_kappa(pairs) if len({label for pair in pairs for label in pair}) > 1 else None
    return {"n": len(pairs), "ayni": sum(a == b for a, b in pairs), "kappa": kappa}


def _tokens(text):
    return re.findall(r"[^\s]+|\n", "\n".join(line.strip() for line in text.strip().splitlines() if line.strip()))


def _letters(words):
    text = normalize(" ".join(words)).replace("İ", "i").replace("I", "ı").lower()
    return "[?]" if "[?]" in text else re.sub(r"[\W_]", "", text)


def _parts(a, b):
    """Agreed words as strings, a dispute as {"a", "b"}. Line breaks, capitals and punctuation are the first labeller's:
    two people rarely agree on a comma, and neither changes what the package says."""
    a, b, parts = _tokens(a), _tokens(b), []
    for kind, i, j, k, l in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        ours, theirs = a[i:j], b[k:l]
        if kind == "equal" or _letters(ours) == _letters(theirs):
            parts += ours
            continue
        parts += ["\n"] * (ours[:1] == ["\n"])
        parts.append({"a": " ".join(w for w in ours if w != "\n"), "b": " ".join(w for w in theirs if w != "\n")})
        parts += ["\n"] * (ours[-1:] == ["\n"] and len(ours) > 1)
    return parts


def compare(first, second, photos):
    """The frozen comparison. Agreement is computed here, before anyone decides anything (09 §3)."""
    names = check(first, photos), check(second, photos)
    if names[0].casefold() == names[1].casefold():
        raise ValueError(f"iki dosya da aynı etiketleyicinin: {names[0]}")
    entries = {}
    for photo in photos:
        a, b = first["cevaplar"][photo["id"]], second["cevaplar"][photo["id"]]
        entry = entries[photo["id"]] = {"uygunluk": {"a": a["uygunluk"], "b": b["uygunluk"]}}
        if a["uygunluk"] == b["uygunluk"] == "girer":
            entry.update(metinler=[a["metin"], b["metin"]], parcalar=_parts(a["metin"], b["metin"]),
                         zor=bool(a.get("zor") or b.get("zor")), laktozsuz=bool(a.get("laktozsuz") or b.get("laktozsuz")),
                         durumlar={c: {"a": a["durumlar"][c]["sonuc"], "b": b["durumlar"][c]["sonuc"]} for c in CONDITIONS})
    both = [e for e in entries.values() if "durumlar" in e]
    return {"etiketleyenler": list(names), "fotolar": entries, "uyum": {
        "uygunluk": _kappa([(e["uygunluk"]["a"], e["uygunluk"]["b"]) for e in entries.values()]),
        "durumlar": {c: _kappa([(e["durumlar"][c]["a"], e["durumlar"][c]["b"]) for e in both]) for c in CONDITIONS}}}


# ---- What one person decides ----

def questions(record, most=MOST_QUESTIONS):
    """([question], how many more there were). Whether a photo counts comes first, then outcomes, then critical words."""
    photo_level, outcomes, words = [], [], []
    for id, entry in record["fotolar"].items():
        if entry["uygunluk"]["a"] != entry["uygunluk"]["b"]:
            photo_level.append({"anahtar": f"{id}|uygunluk", "tur": "uygunluk", "foto": id, **entry["uygunluk"]})
            continue
        for condition, given in entry.get("durumlar", {}).items():
            if given["a"] != given["b"] and not (condition == "laktoz_intoleransi" and entry["laktozsuz"]):
                outcomes.append({"anahtar": f"{id}|{condition}", "tur": condition, "foto": id, **given})
        parts = entry.get("parcalar", [])
        for i, part in enumerate(parts):
            if isinstance(part, dict) and CRITICAL.search(normalize(f"{part['a']} {part['b']}", folded=True).lower()):
                near = [" ".join(p for p in piece if isinstance(p, str) and p != "\n") for piece in (parts[max(0, i - 5):i], parts[i + 1:i + 6])]
                words.append({"anahtar": f"{id}|kelime|{i}", "tur": "kelime", "foto": id, **part, "cevre": f"{near[0]} … {near[1]}"})
    everything = photo_level + outcomes + words
    return everything[:most], max(0, len(everything) - most)


def reference(record, decisions=None):
    """Agreed answers and the person's decisions. A disputed photo, outcome or line without a decision is absent; a
    decision of None ("neither") leaves it absent."""
    decisions, photos = decisions or {}, {}
    for id, entry in record["fotolar"].items():
        a, b = entry["uygunluk"]["a"], entry["uygunluk"]["b"]
        choice = a if a == b else decisions.get(f"{id}|uygunluk")
        if choice != "girer" or a != b:
            photos[id] = {"uygunluk": choice if choice and choice != "girer" else "uyusmadi"}
            continue
        lines, line, disputed = [], [], False
        for i, part in enumerate([*entry["parcalar"], "\n"]):
            if part == "\n":
                if line and not disputed:
                    lines.append(" ".join(line))
                line, disputed = [], False
            elif isinstance(part, str):
                line.append(part)
            elif (decided := decisions.get(f"{id}|kelime|{i}")) is not None:
                line += [decided] if decided else []             # "" means: nothing is printed here
            else:
                disputed = True
        outcomes = {}
        for condition, given in entry["durumlar"].items():
            agreed = given["a"] == given["b"]
            outcome = given["a"] if agreed else decisions.get(f"{id}|{condition}")
            if outcome and not (condition == "laktoz_intoleransi" and entry["laktozsuz"]):
                outcomes[condition] = {"sonuc": outcome, "yol": "uyum" if agreed else "kisi"}
        photos[id] = {"uygunluk": "girer", "metinler": entry["metinler"], "satirlar": [l for l in lines if "[?]" not in l],
                      "zor": entry["zor"], "durumlar": outcomes}
    return photos
