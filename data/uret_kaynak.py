"""data/sozluk/olasi_kaynak.csv: which allergens each concept of the dictionary can come from, as a language model sees it.

It never decides a result (red line 1). The app uses it in one direction only: a concept with a source here, on which no
rule fired, stops the headline "Süt listede yok". A concept the model did not know is left out, which stops it as well.

    set -a; . ~/.config/nutriscan/llm.env; set +a; PYTHONPATH=service python data/uret_kaynak.py
"""
import csv
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from nutriscan.explain.words import WordHelper, WordHelpUnavailable, deepseek
from nutriscan.matching import Dictionary

OUT = Path(__file__).parent / "sozluk" / "olasi_kaynak.csv"
PER_REQUEST, TRIES = 8, 3
# Names that do not say what the thing was made from. The model answered for the usual kind (maize starch, pork or beef
# gelatine); any kind can stand behind the word, so the rarer one is added by hand. It can only raise a doubt.
UNNAMED_KIND = {
    "E428": "fish", "en:gelatin": "fish", "en:collagen": "fish",
    "E1499": "gluten", "en:modified-starch": "gluten", "en:starch": "gluten", "en:fiber": "gluten", "en:yeast-extract": "gluten",
    "en:hydrolysed-protein": "egg|fish|gluten|milk|soy",
}


def main():
    helper = WordHelper(deepseek(os.environ["NUTRISCAN_WORDS_API_KEY"], os.environ["NUTRISCAN_WORDS_MODEL"]))
    dictionary = Dictionary()
    names = {concept: {name for name in (dictionary.name_tr(concept), row.get("ad_en")) if name and len(name) <= 60}
             for concept, row in dictionary.concepts.items()}
    words = sorted({name for each in names.values() for name in each})
    told = {}

    def ask(part):
        for _ in range(TRIES):
            try:
                return helper.explain(part)
            except WordHelpUnavailable:
                continue
        return []

    with ThreadPoolExecutor(24) as pool:
        for rows in pool.map(ask, [words[i:i + PER_REQUEST] for i in range(0, len(words), PER_REQUEST)]):
            told.update({row["word"]: set(row["sources"]) for row in rows if "sources" in row})
    lines = []
    for concept, each in sorted(names.items()):
        answers = [told[name] for name in each if name in told]
        if answers:       # the Turkish and the English name are asked apart; either one is enough to raise a doubt
            by_hand = set(UNNAMED_KIND.get(concept, "").split("|")) - {""}
            lines.append((concept, "|".join(sorted(by_hand.union(*answers)))))
    with OUT.open("w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(("kavram_id", "kaynaklar"))
        writer.writerows(lines)
    print(len(names), "kavram,", len(lines), "cevaplı,", sum(1 for _, sources in lines if sources), "kaynaklı", file=sys.stderr)


if __name__ == "__main__":
    main()
