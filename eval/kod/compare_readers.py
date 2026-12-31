"""Where two readers of the same photo disagree, and which disagreements reach the outcome. Needs no reference, so it says
nothing about who is right: two readings can agree and both be wrong.

    python -m eval.kod.compare_readers       (prints the tables of docs/arastirma/okuma-karsilastirma.md)
"""
import difflib
import functools
import json
import re
from collections import Counter

from nutriscan import pipeline, rules as rule_table
from nutriscan.matching import Dictionary

from . import served
from .labels import ROOT
from .reading import distance, normalize

DUMP = ROOT / "tests" / "fixtures" / "ocr" / "turkcesiz_okuma.json"
FOOD = ("resim_2.jpeg", "resim_3.jpeg", "resim_5.jpeg", "resim_9.jpeg", "resim_11.jpeg", "resim_14.jpeg", "gofret.jpg", "kuruyemis.jpg", "yogurt.jpg")
CONDITIONS = ("colyak", "laktoz_intoleransi")
KINDS = ("yalnız Türkçe harf", "harf hatası", "birleşen/bölünen kelime", "atlanan yazı", "fazla yazı", "karışmış parça")

# Misreadings of milk and wheat words seen in the readings, with what the package probably says. "Probably": judged from
# the context, not from a reference.
SEEN = [
    ("Yagsza Süit Tozu %8", "Yağsız Süt Tozu %8", "iOS", "resim_2"), ("Tam Vngh Sit\nNH", "Tam Yağlı Süt Tozu", "iOS", "resim_2"),
    ("Tam Yogjh sit\nN", "Tam Yağlı Süt Tozu", "Mac", "resim_2"), ("Süt Urümü", "Süt Ürünü", "Mac", "resim_2"),
    ("Süt Urün", "Süt Ürünü", "iOS", "gofret"), ("inek siti", "inek sütü", "Mac", "yogurt"),
    ("silt yağı", "süt yağı", "Mac", "yogurt"), ("suray unu", "buğday unu", "Mac", "resim_16"),
    ("inek sunu", "inek sütü", "Mac", "resim_20"), ("sit proteini", "süt proteini", "Mac", "yogurt"),
    ("Peynir Alt Scryu Tozu", "Peynir Altı Suyu Tozu", "iOS", "resim_2"), ("Peyniraiti Suyu Tozu", "Peyniraltı Suyu Tozu", "iOS", "resim_11"),
]


def plain(text):
    return normalize(text, folded=True).lower()


def _kind(ours, theirs):
    a, b = plain("".join(ours)), plain("".join(theirs))
    if a == b:
        return KINDS[0]
    if not b:
        return KINDS[3]
    if not a:
        return KINDS[4]
    if len(ours) != len(theirs):
        return KINDS[2] if a.replace(" ", "") == b.replace(" ", "") else KINDS[5]
    return KINDS[1]


def differences(first, second):
    """[(kind, words of the first reading, words of the second, first reading with only this piece exchanged)]"""
    a, b = re.findall(r"\S+\s*", first), re.findall(r"\S+\s*", second)          # a word keeps the space or line end after it
    found = []
    for tag, i, j, k, l in difflib.SequenceMatcher(None, [plain(w) for w in a], [plain(w) for w in b], autojunk=False).get_opcodes():
        # Words whose plain letters are the same stand opposite each other one by one; so do equally long exchanges.
        pairs = [(i + n, i + n + 1, k + n, k + n + 1) for n in range(j - i)] if j - i == l - k else [(i, j, k, l)]
        for i1, j1, k1, l1 in pairs:
            ours, theirs = "".join(a[i1:j1]), "".join(b[k1:l1])
            if ours.split() != theirs.split():
                found.append((_kind(a[i1:j1], b[k1:l1]), ours.strip(), theirs.strip(), "".join(a[:i1] + b[k1:l1] + a[j1:])))
    return found


class Engine:
    def __init__(self):
        self.dictionary, self.rules = Dictionary(), rule_table.load_rules(include_drafts=True)
        self.dictionary.match = functools.cache(self.dictionary.match)

    def outcomes(self, text):
        results = pipeline.analyze(text, {}, False, list(CONDITIONS), dictionary=self.dictionary, rules=self.rules, include_drafts=True).results
        return {condition: results[condition]["sonuc"] for condition in CONDITIONS}

    def mentions(self, text):
        return [m.raw for m, _ in served.read(self.dictionary, text)]

    def alone(self, mention):
        """The outcome if this were the only telling word on the label."""
        return self.outcomes(f"İçindekiler: {mention}, tuz.")


def fragile_words(engine, first, second):
    """[(mention in the first reading, its counterpart in the second, condition, outcomes alone)] where the first reading
    warns and the second does not. The counterpart is the closest mention; None when nothing is close."""
    found, quiet = [], engine.alone("mısır")
    others = engine.mentions(second)
    for mention in dict.fromkeys(engine.mentions(first)):
        warned = {c: o for c, o in engine.alone(mention).items() if o != quiet[c]}
        if not warned or not others:
            continue
        word = plain(mention)
        apart = {other: distance(word, plain(other)) / max(len(word), len(plain(other)), 1) for other in others}
        closest = min(others, key=apart.get)
        near = apart[closest] <= 0.5
        read = engine.alone(closest) if near else quiet
        found += [(mention, closest if near else None, c, o, read[c]) for c, o in warned.items() if read[c] != o]
    return found


def main():
    engine, dump = Engine(), json.loads(DUMP.read_text(encoding="utf-8"))
    print(f"Kural: taslaklar dahil ({len(engine.rules)} satır). Sözlük: {served.DICTIONARY_LABELS[engine.dictionary.include_drafts]}.")
    kinds, flips = Counter(), Counter()
    for file in FOOD:
        mac, ios = (dump[file][key]["t"] for key in ("mac", "sim"))
        base, other = engine.outcomes(mac), engine.outcomes(ios)
        print(f"## {file}: " + ", ".join(f"{c} {base[c]}" + (f" → {other[c]}" if other[c] != base[c] else "") for c in CONDITIONS))
        for kind, ours, theirs, exchanged in differences(mac, ios):
            kinds[kind] += 1
            changed = {c: o for c, o in engine.outcomes(exchanged).items() if o != base[c]}
            if changed:
                flips[kind] += 1
                print("  tek başına değiştirir:", kind, repr(ours), "→", repr(theirs), changed)
        for title, pair in (("yalnız Mac tanıdı", (mac, ios)), ("yalnız iOS tanıdı", (ios, mac))):
            for row in fragile_words(engine, *pair):
                print(f"  {title}:", row)
    quiet = engine.alone("mısır")
    for read, printed, reader, photo in SEEN:
        lost = {c: o for c, o in engine.alone(printed).items() if o != quiet[c] and engine.alone(read)[c] != o}
        print(f"{'uyarı düşer' if lost else 'uyarı kalır'}: {read!r} ← {printed!r} ({reader}, {photo})", lost or "")
    for kind in KINDS:
        print(f"{kind}: {kinds[kind]} fark, {flips[kind]} tanesi tek başına sonucu değiştiriyor")


if __name__ == "__main__":
    main()
