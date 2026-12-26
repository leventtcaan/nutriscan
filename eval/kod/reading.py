"""How far a reading is from the text on the package: letter errors, skipped lines, and ratios with a package-level interval."""
import random
import re
import unicodedata

SKIPPED_ABOVE = 0.4         # share of a line's letters that no place in the reading matches; pre-registered (onkayit-uctan-uca.md §3)
_HEADING = re.compile(r"^\s*[İIiı]çindekiler\s*[:;.]?", re.IGNORECASE)
_FOLD = str.maketrans("ıİşŞğĞüÜöÖçÇâÂîÎûÛ", "iIsSgGuUoOcCaAiIuU")


def normalize(text, folded=False):
    """One line, single spaces, composed letters, no "İçindekiler:" heading. `folded` also sets Turkish letters aside."""
    text = " ".join(_HEADING.sub("", unicodedata.normalize("NFC", text)).split())
    return text.translate(_FOLD) if folded else text


def distance(pattern, text, anywhere=False):
    """Levenshtein distance; with `anywhere`, to the best matching piece of `text`.

    Myers' bit-parallel algorithm (J. ACM 1999;46(3):395-415): one column of the table is one Python integer."""
    m = len(pattern)
    if not m:
        return 0 if anywhere else len(text)
    mask, last = (1 << m) - 1, 1 << (m - 1)
    places = {}
    for i, letter in enumerate(pattern):
        places[letter] = places.get(letter, 0) | 1 << i
    plus, minus, score = mask, 0, m
    best = score
    for letter in text:
        equal = places.get(letter, 0)
        vertical = equal | minus
        horizontal = (((equal & plus) + plus) ^ plus) | equal
        up = minus | ~(horizontal | plus) & mask
        down = plus & horizontal
        score += bool(up & last) - bool(down & last)
        up = up << 1 | (not anywhere)
        down <<= 1
        plus = (down | ~(vertical | up)) & mask
        minus = up & vertical & mask
        best = min(best, score)
    return best if anywhere else score


def letter_errors(gold, read, folded=False):
    """(edits, letters in the reference); their ratio is the letter error rate."""
    gold, read = normalize(gold, folded), normalize(read, folded)
    return distance(gold, read), len(gold)


def line_errors(lines, read, folded=False):
    """(edits, letters) over reference lines, each against the best matching place in the reading. Unlike letter_errors it
    needs no complete reference text; writing the reader added elsewhere is not counted."""
    read, plain = normalize(read, folded), [normalize(line, folded) for line in lines]
    return sum(distance(line, read, anywhere=True) for line in plain), sum(map(len, plain))


def checked_lines(gold):
    """Reference lines (a text or a list) with at least three letters or digits; anything shorter is found somewhere by chance."""
    return [line.strip() for line in (gold.splitlines() if isinstance(gold, str) else gold) if len(re.sub(r"\W", "", normalize(line))) >= 3]


def skipped_lines(gold, read):
    """Reference lines that appear nowhere in the reading. Turkish letters and capitals are set aside: a misread line is
    not a skipped one. The place does not matter, because the app moves "içerebilir" sentences to the end."""
    read = normalize(read, folded=True).lower()
    skipped = []
    for line in checked_lines(gold):
        plain = normalize(line, folded=True).lower()
        if distance(plain, read, anywhere=True) > SKIPPED_ABOVE * len(plain):
            skipped.append(line)
    return skipped


def package_ratio(rows, draws=2000, seed=2026):
    """rows: (package, k, n) per photo. The interval resamples whole packages, because lines and photos of one package
    share the same print, light and mistakes. Percentile bootstrap, fixed seed; None for fewer than two packages
    and when nothing (or everything) failed: resampling identical packages would claim a certainty the data lack."""
    packages = {}
    for package, k, n in rows:
        old = packages.get(package, (0, 0))
        packages[package] = old[0] + k, old[1] + n
    counts = [pair for _, pair in sorted(packages.items()) if pair[1]]
    k, n = sum(c[0] for c in counts), sum(c[1] for c in counts)
    interval = None
    if len(counts) > 1 and 0 < k != n:
        rng = random.Random(seed)
        values = []
        for _ in range(draws):
            sample = rng.choices(counts, k=len(counts))
            values.append(sum(c[0] for c in sample) / sum(c[1] for c in sample))
        values.sort()
        interval = values[round(0.025 * (draws - 1))], values[round(0.975 * (draws - 1))]
    return {"k": k, "n": n, "packages": len(counts), "value": k / n if n else None, "ci": interval}
