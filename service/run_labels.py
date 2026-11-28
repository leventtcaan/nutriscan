"""Run the matcher and rule table on label texts and write a readable report.

    python3 service/run_labels.py                       # tests/eslesme/etiketler.csv → tests/eslesme/rapor.md
    python3 service/run_labels.py <labels.csv> <out.md>
    python3 service/run_labels.py --include-drafts      # experiment: also run draft rules (never the product answer)
Columns of the labels file: urun, kategori, sivi (evet/hayir), icindekiler, sekerler_g_100, tuz_g_100, ornek_mi
"""
import collections
import csv
import pathlib
import sys

from nutriscan.matching import Dictionary
from nutriscan.pipeline import match_all
from nutriscan.rules import evaluate, load_rules
from nutriscan.text import split_label

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONDITIONS = {"colyak": "Çölyak", "diyabet": "Diyabet", "kronik_bobrek": "Kronik böbrek hastalığı", "hipertansiyon": "Hipertansiyon",
              "laktoz_intoleransi": "Laktoz intoleransı", "fenilketonuri": "Fenilketonüri", "sulfit_hassasiyeti": "Sülfit hassasiyeti"}


def num(v):
    v = (v or "").strip().replace(",", ".")
    return float(v) if v else None


def main(src, dst, include_drafts=False):
    d, rules = Dictionary(), load_rules(include_drafts=include_drafts)
    labels = list(csv.DictReader(open(src, encoding="utf-8")))
    stats, unknown_terms, lines = collections.Counter(), collections.Counter(), []
    for lab in labels:
        mentions, may, full = split_label(lab["icindekiler"])
        matched, may_matched = match_all(d, mentions), match_all(d, may)
        for m, x in matched:
            stats[x.method] += 1
            if x.method == "unknown":
                unknown_terms[m.norm] += 1
        nutrition = {"sekerler_g_100": num(lab.get("sekerler_g_100")), "tuz_g_100": num(lab.get("tuz_g_100"))}
        res = evaluate(d, matched, may_matched, full, nutrition, lab.get("sivi") == "evet", list(CONDITIONS), rules)
        tag = " *(örnek etiket)*" if lab.get("ornek_mi") == "evet" else ""
        lines += [f"## {lab['urun']}{tag}", "", f"> {lab['icindekiler']}", ""]
        lines += ["| Etiketteki ifade | Eşleşen kavram | Yöntem |", "|---|---|---|"]
        for m, x in matched + may_matched:
            name = d.name(x.concept_id) if x.concept_id else "—"
            where = " *(içerebilir)*" if m.kind == "may_contain" else ""
            lines.append(f"| {m.raw}{where} | {name} `{x.concept_id}` | {x.method}{f' ({x.score})' if x.method == 'fuzzy' else ''} |")
        lines += ["", "| Durum | Sonuç | Neden | Kaynak |", "|---|---|---|---|"]
        for c, label in CONDITIONS.items():
            r = res[c]
            why = "; ".join(f"{f['kural_id']}: {f['neden']}" for f in r["kurallar"]) or "kural tetiklenmedi"
            src_ = "; ".join(sorted({f["kaynak"] for f in r["kurallar"]}))
            lines.append(f"| {label} | **{r['sonuc']}** | {why} | {src_} |")
        lines.append("")
    total = sum(stats.values())
    mode = ("**Deney modu: taslak kurallar dahil** — ürün yanıtında bu satırlar kullanılmaz." if include_drafts
            else f"Ürün modu: yalnız etkin kurallar ({len(rules)} satır).")
    head = [f"# Eşleme ve kural raporu — {len(labels)} etiket", "", mode, "",
            f"Toplam ifade: **{total}** · E-kodu: {stats['e_code']} · birebir: {stats['exact']} · çoğul: {stats['plural']} · gürültü: {stats['noise']} · "
            f"bulanık: {stats['fuzzy']} · fonksiyon adı: {stats['function_label']} · **tanınmayan: {stats['unknown']}**"
            + (f" (%{100 * stats['unknown'] / total:.0f})" if total else ""), ""]
    if unknown_terms:
        head += ["**Tanınmayan ifadeler (Türkçeleştirme listesi):** "
                 + ", ".join(f"{t} ×{n}" if n > 1 else t for t, n in unknown_terms.most_common()), ""]
    pathlib.Path(dst).write_text("\n".join(head + lines) + "\n", encoding="utf-8")
    print("\n".join(head))


if __name__ == "__main__":
    drafts = "--include-drafts" in sys.argv[1:]
    a = [x for x in sys.argv[1:] if x != "--include-drafts"]
    main(a[0] if a else ROOT / "tests/eslesme/etiketler.csv", a[1] if len(a) > 1 else ROOT / "tests/eslesme/rapor.md",
         include_drafts=drafts)
