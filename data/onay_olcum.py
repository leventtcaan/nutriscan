"""What each draft row does on real labels, in which order to review, and how much of the reading comes back (data/onay.py).

Example sentences and the order come only from the development part of the product file; the measurement part gives rates
alone (data/sozluk_kapsam.py explains the split)."""
import csv
import datetime
import functools
import json
import pathlib
import re
import shutil
import tempfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import onay
import sozluk_kapsam

from nutriscan import pipeline
from nutriscan.matching import Dictionary
from nutriscan.matching.lexical import LINK, LINK_SELF, NO_LINK
from nutriscan.rules import active_rules, evaluate, load_rules
from nutriscan.text import fold, normalize, split_label

STEPS = (0, 25, 50, 100, 200, 300, 400)
EXAMPLES = 2
AROUND = 60
TEMPLATE = pathlib.Path(__file__).with_name("onay_sayfa.html")


@functools.cache
def _dictionary(folder=None):
    dictionary = Dictionary(folder)
    dictionary.match = functools.cache(dictionary.match)
    return dictionary


@functools.cache
def _rules():
    review = {"durum_satir": "etkin", "kontrol_eden_1": "ölçüm 1", "kontrol_eden_2": "ölçüm 2", "yazan": ""}
    return active_rules([{**r, **review} if r["durum_satir"] == "taslak" else r for r in load_rules(include_drafts=True)])


def _read(text):
    """One label: [(alias, concept, raw)] of what was read, and the rules that fired."""
    dictionary = _dictionary()
    mentions, may, full = split_label(text)
    matched, may_matched = pipeline.match_all(dictionary, mentions), pipeline.match_all(dictionary, may)
    results = evaluate(dictionary, matched, may_matched, full, {}, True, sorted({r["durum"] for r in _rules()}), _rules())
    return ([(x.alias, x.concept_id, m.raw) for m, x in (*matched, *may_matched) if x.concept_id],
            sorted({reason["kural_id"] for result in results.values() for reason in result["kurallar"]}))


def _rates(job):
    folder, text = job
    read = total = 0
    mentions, may, _ = split_label(text)
    dictionary = _dictionary(folder)
    for _, match in pipeline.match_all(dictionary, mentions) + pipeline.match_all(dictionary, may):
        if match.method != "noise":
            total += 1
            read += bool(match.concept_id or match.method == "function_label")
    return read, total


def coverage(aliases, texts, pool, data=onay.DATA):
    """(share of phrases read, share of labels read completely) when only these team names are active."""
    table = onay.TABLES["yazim"]
    with tempfile.TemporaryDirectory() as folder:
        copy = pathlib.Path(folder) / "data"
        shutil.copytree(data, copy)
        rows = onay.read(data / table.path)
        with open(copy / table.path, "w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(file, rows[0].keys())
            writer.writeheader()
            writer.writerows(row for row in rows if onay.row_key(table, row) in aliases)
        labels = list(pool.map(_rates, [(str(copy), text) for text in texts], chunksize=40))
    total = sum(t for _, t in labels)
    return (sum(r for r, _ in labels) / total if total else 0.0), sum(r == t for r, t in labels) / len(labels)


def _excerpt(text, raw):
    at = text.find(raw)
    if at < 0:
        return None
    start, end = max(0, at - AROUND), at + len(raw) + AROUND
    return ["…" * (start > 0) + text[start:at], raw, text[at + len(raw):end] + "…" * (end < len(text))]


def cards(texts, pool, data=onay.DATA):
    """One card per draft row: what it says, how many labels it touches, whether it can change a result; best first."""
    dictionary, rules = _dictionary(), _rules()
    names = {row["durum_id"]: row["ad_tr"] for row in onay.read(data / "kurallar" / "durumlar.csv")}
    targets = defaultdict(set)                             # concept → {"Çölyak: Uygun değil"}
    for rule in rules:
        if rule["kural_turu"] in ("varlik", "icerebilir"):
            for concept in filter(None, (part.strip() for part in rule["hedef"].split("|"))):
                targets[concept].add(f"{names[rule['durum']]}: {rule['sonuc']}")

    def effects(concept):
        return sorted(set().union(*(targets.get(c, set()) for c in (concept, *dictionary.ancestors(concept)))))

    by_alias, by_concept, by_itself, by_rule = defaultdict(dict), defaultdict(dict), defaultdict(dict), defaultdict(set)
    for number, (found, fired) in enumerate(pool.map(_read, texts, chunksize=20)):
        for alias, concept, raw in found:
            by_alias[alias, concept].setdefault(number, raw)
            by_itself[concept].setdefault(number, raw)
            for c in (concept, *dictionary.ancestors(concept)):
                by_concept[c].setdefault(number, raw)
        for rule_id in fired:
            by_rule[rule_id].add(number)

    def examples(hits):
        shown = [e for number, raw in list(hits.items())[:20] if (e := _excerpt(texts[number], raw))]
        return shown[:EXAMPLES]

    known, sources = onay.authors(data), onay.read_sources(data)
    log, rows_by_id = onay.read_log(data), {row["kural_id"]: row for row in onay.read(data / onay.TABLES["kural"].path)}
    out = []
    for kind, table in onay.TABLES.items():
        for row in onay.read(data / table.path):
            if onay.is_active(row, table) or row[table.status] == "emekli":
                continue
            key, digest = onay.row_key(table, row), onay.digest_of(kind, row, sources)
            words = onay.last_words(log, kind, key, digest)
            card = {"tur": kind, "anahtar": key, "icerik": digest, "yazan": known.get((kind, key, onay.content(table, row))),
                    "bakan": {p: [word, onay.times_decided(log, p, kind, key, digest)] for p, word in words.items()}}
            if kind == "yazim":
                concept, text = row["kavram_id"], normalize(row["metin"])
                hits = {**by_alias.get((fold(text), concept), {}), **by_alias.get((text, concept), {})}
                parents = [dictionary.name(p) for p in dictionary.ancestors(concept)]
                card.update(baslik=f"“{row['metin']}”", iddia=f"= {dictionary.name(concept)}",
                            ayrinti=[f"Kavram: {concept}", f"İngilizce adı: {dictionary.concepts.get(concept, {}).get('ad_en') or '—'}",
                                     f"Üst kavramlar: {', '.join(parents) or 'yok'}"], etki=effects(concept),
                            dogruysa=f"Etikette “{row['metin']}” görünce {dictionary.name(concept)} sayılır.",
                            yanlissa="Bu yazım tanınmaz; geçtiği ürün olumlu sonuç alamaz (Doğrulanamadı).")
            elif kind == "bag":
                child, parent, relation = row["kavram_id"], row["ust_id"], row["iliski"]
                hits = (by_itself if relation == LINK_SELF else by_concept).get(child, {})       # self-only: not its children
                linked = relation in (LINK, LINK_SELF)
                a, b = dictionary.name(child), dictionary.name(parent)
                card.update(baslik=f"{a} → {b}", iddia=f"{a} bir {b} ürünüdür" if linked else f"{a}, {b} SAYILMAZ",
                            ayrinti=[f"Gerekçe: {row['gerekce']}", f"{child} → {parent}"]
                            + (["Yalnız kendisi için; alt türlerine geçmez."] if relation == LINK_SELF else []),
                            etki=effects(parent),
                            dogruysa=f"{a} geçen etikette {b} kuralları çalışır." if linked else f"{a} geçince {b} kuralları çalışmaz.",
                            yanlissa=f"{a} geçen etikette {b} uyarısı çıkmaz." if linked
                            else f"Karar kalkar; {a} için {b} bağı eklenmesi gerekir (uyarı kaçıyor olabilir).")
                assert relation in (LINK, LINK_SELF, NO_LINK)
            elif kind == "ad":
                concept, name = row["kavram_id"], row["ad_tr"]
                hits, record = by_itself.get(concept, {}), dictionary.concepts.get(concept, {})
                parents = [dictionary.name(p) for p in dictionary.ancestors(concept)]
                team = record.get("kaynak", "").startswith("ekip")          # no OFF record: the name row approves the concept too
                card.update(baslik=f"“{name}”", iddia=f"= {record.get('ad_en') or concept}",
                            ayrinti=[f"Kavram: {concept}", f"Bugünkü ad: {record.get('ad_tr') or 'yok'}",
                                     f"Üst kavramlar: {', '.join(parents) or 'yok'}"], etki=effects(concept) if team else [],
                            dogruysa=f"Ekranda bu madde “{name}” diye yazılır." + (" Kavramın kendisi de onaylanmış olur." if team else ""),
                            yanlissa="Kavram kullanılmaz; ona bağlı yazımlar da tanınmaz." if team else "Bu ad ekranda görünmez.")
            else:
                hits = dict.fromkeys(by_rule.get(row["kural_id"], ()), "")
                source = sources.get(row["kaynak_id"], {})
                url = (re.search(r"https?://\S+", source.get("url", "")) or [""])[0].rstrip(";,")
                card.update(baslik=f"{names[row['durum']]} · {row['kural_id']}", iddia=row["aciklama_tr"],
                            ayrinti=[f"Tür: {row['kural_turu']} · Sonuç: {row['sonuc'] or row['bantlar']}",
                                     f"Hedef: {', '.join(dictionary.name(c) for c in row['hedef'].split('|')) or '—'}",
                                     f"Muaf: {', '.join(dictionary.name(c) for c in row['muaf'].split('|') if c) or 'yok'}",
                                     *(f"Yalnız {i} çalışmazsa geçerli: {rows_by_id[i]['aciklama_tr'] if i in rows_by_id else '?'}"
                                       for i in filter(None, row["bagimlilik"].split("|"))),
                                     f"Kaynak: {source.get('baslik', row['kaynak_id'])}, {row['kaynak_bolum']}"],
                            adres=url, etki=[f"{names[row['durum']]}: {row['sonuc'] or 'miktara göre'}"],
                            dogruysa="İkinci kişi de onaylarsa kural ürün sonucunu belirler.",
                            yanlissa="Kural taslak kalır; bu durum için sonuç üretmez.")
            card["etiket"] = len(hits) if kind != "kural" or row["kural_turu"] in ("varlik", "icerebilir", "beyan") else None
            card["ornek"] = examples(hits) if kind != "kural" else []
            out.append(card)
    # Rows seen on many labels first; a row that can change a result counts double. Rules are a deck of their own.
    return sorted(out, key=lambda c: (c["tur"] == "kural", -(c["etiket"] or 0) * (2 if c["etki"] else 1), not c["etki"], c["anahtar"]))


def curve(deck, texts, pool, data=onay.DATA):
    """[(rows reviewed in this order, phrases read, labels read completely)] on the measurement part; [] without labels."""
    if not texts:
        return []
    table = onay.TABLES["yazim"]
    active = {onay.row_key(table, row) for row in onay.read(data / table.path) if onay.is_active(row, table)}
    order = [card for card in deck if card["tur"] != "kural"]
    steps = [n for n in STEPS if n < len(order)] + [len(order)]
    return [(n, *coverage(active | {c["anahtar"] for c in order[:n] if c["tur"] == "yazim"}, texts, pool, data)) for n in steps]


def build(products, page, data=onay.DATA):
    texts = sozluk_kapsam.read_texts(products)
    split = {part: [text for norm, text in texts.items() if sozluk_kapsam.in_measurement_part(norm) == part] for part in (False, True)}
    with ProcessPoolExecutor(4) as pool:
        deck = cards(split[False], pool, data)
        points = curve(deck, split[True], pool, data)
    facts = {"tarih": datetime.date.today().isoformat(), "kisiler": list(onay.PEOPLE), "egri": points,
             "etiket": len(split[False]), "olcum_etiketi": len(split[True]), "kartlar": deck}
    payload = json.dumps(facts, ensure_ascii=False).replace("<", "\\u003c")          # label text cannot close the script tag
    page.write_text(TEMPLATE.read_text(encoding="utf-8").replace("/*VERI*/null", payload), encoding="utf-8")
    counts = {kind: sum(card["tur"] == kind for card in deck) for kind in onay.TABLES}
    lines = [f"{page}: {counts['yazim']} yazım, {counts['bag']} bağ, {counts['kural']} kural"]
    lines += [f"  ilk {n:>3} satır: okunan ifade %{100 * read:.1f}, tamamı okunan etiket %{100 * full:.1f}" for n, read, full in points]
    lines += [] if points else ["  kapsam ölçülmedi: ölçüm bölümüne düşen etiket yok"]
    for person in onay.PEOPLE:
        lines.append(f"  {person}: bakabileceği {sum(c['yazan'] != person for c in deck)}, kendi eklediği {sum(c['yazan'] == person for c in deck)}")
    return "\n".join(lines)
