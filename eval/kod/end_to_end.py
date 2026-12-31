"""From the text on the package to the outcome on the screen, measured against the reference (onkayit-uctan-uca.md).

Every source of text goes through the product pipeline: what each of the two labellers wrote, then what each reader read.
An error the labellers' texts share is the engine's; an error only a reader has comes from reading.
"""
import functools
import json
import shlex
import sys
from collections import Counter
from datetime import date
from pathlib import Path

from nutriscan import pipeline, rules as rule_table
from nutriscan.api.versions import build_versions
from nutriscan.matching import Dictionary

from . import metrics, reading, served

UNVERIFIED, NO_ISSUE = "Doğrulanamadı", "Engel bulunmadı"
SET_NOTES = {
    "gelistirme": "Bu fotoğraflar okuma kodu ve sözlük yazılırken kullanıldı. Sonuç genelleme iddiası taşımaz, kabul ölçütleri uygulanmaz.",
    "off": "Open Food Facts'e gönüllülerin yüklediği içindekiler fotoğrafları (CC BY-SA). Geliştirmede kullanılmadı; kategori kotalı, market geneline oranlanmaz.",
    "off-gorulmus": "Aynı kaynaktan ama sözlük bu paketlerin metinlerine bakılarak büyütüldü (data/sozluk_kapsam.py). Sınav sorusu önceden görülmüş sayılır.",
    "saha": "Mağazada toplanan, geliştirmede kullanılmayan paketler.",
}


def _concepts(dictionary, text):
    """Concepts the matcher finds, and how many mentions it read and could not name."""
    pairs = served.read(dictionary, text)
    return {x.concept_id for _, x in pairs if x.concept_id}, sum(x.method == "unknown" for _, x in pairs), len(pairs)


def _shown(result, complete):
    """The outcome the app shows: an incomplete reading never says "Engel bulunmadı" (withUnreadLines in the app)."""
    return UNVERIFIED if result == NO_ISSUE and not complete else result


def _outcome_rates(cases):
    """Per package: a package fails when any of its photos fails, so two photos of one package are one trial."""
    def rate(event, among=lambda case: True):
        packages = {}
        for case in filter(among, cases):
            packages[case["paket"]] = packages.get(case["paket"], False) or event(case)
        return metrics.rate(sum(packages.values()), len(packages))

    expected, actual = (lambda case: metrics.SEVERITY[case["beklenen"]]), (lambda case: metrics.SEVERITY[case["sistem"]])
    warned = lambda case: case["beklenen"] in metrics.WARNINGS
    return {
        "kacan_uyari": rate(lambda case: actual(case) < expected(case), warned),
        "sorun_yok_denen": rate(lambda case: case["sistem"] == NO_ISSUE, warned),
        "gereksiz_uyari": rate(lambda case: actual(case) > expected(case), lambda case: case["beklenen"] != "Uygun değil"),
        "dogrulanamadi": rate(lambda case: case["sistem"] == UNVERIFIED),
    }


def _source(photos, gold, readings, analyze, dictionary):
    present = [p for p in photos if p["id"] in readings]
    cases, letters, folded, lines, concepts, unnamed = [], [], [], [], [], []
    for photo in present:
        id, package, reference, read = photo["id"], photo["paket"], gold[photo["id"]], readings[photo["id"]]
        text = read.get("metin", "")
        letters.append((package, *reading.line_errors(reference["satirlar"], text)))
        folded.append((package, *reading.line_errors(reference["satirlar"], text, folded=True)))
        skipped = reading.skipped_lines(reference["satirlar"], text)
        lines.append((package, len(skipped), len(reading.checked_lines(reference["satirlar"]))))
        wanted = set.intersection(*(_concepts(dictionary, written)[0] for written in reference["metinler"]))
        found, unknown, total = _concepts(dictionary, text) if text else (set(), 0, 0)
        concepts.append((package, len(wanted - found), len(wanted)))
        unnamed.append((package, unknown, total))
        results = analyze(text, list(reference["durumlar"])) if text else {}
        for condition, expected in reference["durumlar"].items():
            system = _shown(results[condition]["sonuc"], read["tam"]) if text else UNVERIFIED
            cases.append({"foto": id, "paket": package, "durum": condition, "beklenen": expected["sonuc"], "sistem": system,
                          "atlanan_satir": skipped, "kaybolan_kavram": sorted(wanted - found)})
    conditions = sorted({case["durum"] for case in cases})
    return {
        "okumasi_yok": [p["id"] for p in photos if p["id"] not in readings],
        "liste_bulunamadi": [p["id"] for p in present if not readings[p["id"]].get("metin")],
        "harf_hatasi": reading.package_ratio(letters),
        "harf_hatasi_turkce_harfsiz": reading.package_ratio(folded),
        "atlanan_satir": reading.package_ratio(lines),
        "kaybolan_kavram": reading.package_ratio(concepts),
        "taninmayan_ifade": reading.package_ratio(unnamed),
        "durumlar": {c: _outcome_rates([case for case in cases if case["durum"] == c]) for c in conditions},
        "vakalar": cases,
    }


def measure(gold, labellers, readers, photos, include_drafts=False, rules=None, dictionary=None):
    mode = "taslak kurallar açık (kuru koşu)" if include_drafts else "ürün (yalnız etkin kurallar)" if rules is None else "verilen kurallar"
    include_drafts = include_drafts or rules is not None
    rules = rule_table.load_rules(include_drafts=include_drafts) if rules is None else rules
    if dictionary is None:
        dictionary = Dictionary(include_drafts=include_drafts)
        dictionary.match = functools.cache(dictionary.match)       # every source repeats the same words; fuzzy search is slow

    def analyze(text, conditions):
        return pipeline.analyze(text, {}, False, conditions, dictionary=dictionary, rules=rules, include_drafts=include_drafts).results

    unlisted = sorted(set(gold) - {p["id"] for p in photos})
    if unlisted:
        raise ValueError(f"referansta listede olmayan fotoğraf var: {', '.join(unlisted)}")
    used = [p for p in photos if gold.get(p["id"], {}).get("uygunluk") == "girer"]
    sets = {}
    for name in dict.fromkeys(p["kume"] for p in used):
        chosen = [p for p in used if p["kume"] == name]
        written = {f"{who} metni": {p["id"]: {"tur": "label", "metin": gold[p["id"]]["metinler"][i], "tam": True} for p in chosen}
                   for i, who in enumerate(labellers)}
        sources = {**written, **{key: reader["okumalar"] for key, reader in readers.items()}}
        sets[name] = {"foto": len(chosen), "paket": len({p["paket"] for p in chosen}),
                      "olculmeyen": {c: sum(c not in gold[p["id"]]["durumlar"] for p in chosen) for c in ("colyak", "laktoz_intoleransi")},
                      "zor_okunan": sum(bool(gold[p["id"]]["zor"]) for p in chosen),
                      "kaynaklar": {key: _source(chosen, gold, readings, analyze, dictionary) for key, readings in sources.items()}}
    return {"mod": mode, "taslak": include_drafts, "sozluk_taslak": dictionary.include_drafts,
            "versions": build_versions(rules, drafts=dictionary.include_drafts),
            "okuyucular": {key: f"{reader['okuyucu']} · {reader['ortam']}" for key, reader in readers.items()},
            "elenen": dict(Counter(e["uygunluk"] for e in gold.values() if e["uygunluk"] != "girer")),
            "etiketleyenler": labellers, "kumeler": sets}


def _cell(rate):
    if not rate["n"]:
        return "—"
    text = f"{rate['k']}/{rate['n']} (%{100 * rate['value']:.1f})"
    return text + (" [%{:.1f}–%{:.1f}]".format(*(100 * x for x in rate["ci"])) if rate["ci"] else "")


def _short(items, most=3):
    """A few items for a table cell; the JSON report has them all."""
    cells = [item.replace("|", "/")[:60] for item in items[:most]]
    return "; ".join(cells) + (f" (+{len(items) - most})" if len(items) > most else "") if items else "—"


def _table(head, rows):
    return ["| " + " | ".join(row) + " |" for row in [head, ["---"] * len(head), *rows]] + [""]


def markdown(result):
    result = {"kisi_karari": 0, **result}
    lines = ["# Uçtan uca ölçüm", "", f"Ölçülen sürüm: `{result['versions']['kb'].split('-')[0]}`. Kural modu: **{result['mod']}**. "
             f"Sözlük: **{served.DICTIONARY_LABELS[result['sozluk_taslak']]}**. Elenen fotoğraf: {result['elenen'] or 'yok'}.", ""]
    lines += [f"- `{key}`: {text}" for key, text in result["okuyucular"].items()]
    lines += ["", "Hücreler pay/payda, oran ve %95 güven aralığıdır. Tek \"doğruluk\" sayısı bilerek yok (ön kayıt §1).", ""]
    lines += [f"**Referans yapay zekâ desteklidir:** iki yapay zekâ modeli ({' ve '.join(result['etiketleyenler'])}) fotoğrafları bağımsız etiketledi. "
              f"{result['kisi_karari']} uyuşmazlığı bir kişi çözdü; kalanlar ölçüme girmedi. İki modelin anlaşması doğru oldukları anlamına gelmez.", ""]
    if before := result.get("uyum"):
        rows = [["fotoğraf ölçüme girer mi", before["uygunluk"]], *before["durumlar"].items()]
        lines += ["## İki modelin uyumu (karar öncesi)", "", *_table(["Soru", "Aynı cevap", "Cohen kappa"], [
            [name, f"{x['ayni']}/{x['n']}", "tanımsız (tek tür cevap)" if x["kappa"] is None else f"{x['kappa']:.2f}"] for name, x in rows])]
    for name, part in result["kumeler"].items():
        lines += [f"## Küme: {name}", "", f"{part['paket']} paket, {part['foto']} fotoğraf, {part['zor_okunan']} zor okunan. {SET_NOTES[name]} "
                  f"Sonucunda anlaşılamayan ya da kuralı olmayan (laktozsuz) fotoğraf: çölyak {part['olculmeyen']['colyak']}, laktoz {part['olculmeyen']['laktoz_intoleransi']}.", ""]
        sources = part["kaynaklar"]
        lines += ["### Okuma ve eşleme", "", *_table(
            ["Metin", "Harf hatası", "Türkçe harf farkı sayılmazsa", "Atlanan satır", "Okumada kaybolan kavram", "Tanınmayan ifade"],
            [[key, *(_cell(s[f]) for f in ("harf_hatasi", "harf_hatasi_turkce_harfsiz", "atlanan_satir", "kaybolan_kavram", "taninmayan_ifade"))]
             for key, s in sources.items()])]
        for condition in dict.fromkeys(c for s in sources.values() for c in s["durumlar"]):
            lines += [f"### Sonuç: {condition}", "", *_table(
                ["Metin", "**Kaçan uyarı**", "bunlardan \"Engel bulunmadı\" denen", "Gereksiz uyarı", "Doğrulanamadı"],
                [[key, *(_cell(s["durumlar"][condition][f]) for f in ("kacan_uyari", "sorun_yok_denen", "gereksiz_uyari", "dogrulanamadi"))]
                 for key, s in sources.items() if condition in s["durumlar"]])]
        for key, source in sources.items():
            for field, text in (("okumasi_yok", "okuması yok, ölçülmedi"), ("liste_bulunamadi", "okuyucu içindekiler listesini bulamadı")):
                if source[field]:
                    lines += [f"- `{key}` {text}: {', '.join(source[field])}"]
        if any(source["okumasi_yok"] for source in sources.values()):
            lines += ["- Metinler aynı paketlerde ölçülmedi: satırları birbiriyle karşılaştırmak yanıltır, paydalara bakın."]
        if name != "gelistirme":
            lines += ["", "Hatalı paketlerin kendisi yalnız JSON'dadır: bu kümeye bakarak kod ya da sözlük düzeltilmez.", ""]
            continue
        wrong = [[key, c["foto"], c["durum"], c["beklenen"], c["sistem"], _short(c["kaybolan_kavram"]), _short(c["atlanan_satir"])]
                 for key, s in sources.items() for c in s["vakalar"] if c["beklenen"] != c["sistem"]]
        lines += ["", "### Farklı çıkan sonuçlar", "", *(_table(
            ["Metin", "Fotoğraf", "Durum", "Referans", "Sistem", "Kaybolan kavram", "Atlanan satır"], wrong) if wrong else ["Yok.", ""])]
    return "\n".join(lines) + "\n"


def write_report(out_dir, result):
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"{date.today().isoformat()}-uctan-uca{'-taslak' if result['taslak'] else ''}"
    data = {**result, "command": shlex.join(sys.orig_argv)}
    path.with_suffix(".json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    path.with_suffix(".md").write_text(markdown(result), encoding="utf-8")
    return path.with_suffix(".md")
