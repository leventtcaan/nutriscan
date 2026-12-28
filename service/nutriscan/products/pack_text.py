"""Finds the ingredient list and the allergen statements among the words read from photos of a package.

The words come from the source's own text recognition, so they hold misread letters. That is why they only ever support a
warning: the product search shows them as a record, and the alternatives never take them as a list to trust."""
import re
from dataclasses import dataclass

from ..text import fold

MAX_LIST, MAX_STATEMENT_LINES, MAX_STATEMENTS = 4_000, 4, 6
_HEADING = re.compile(r"\b[il1]?[çc]?[il1]ndek[il1]l{1,2}[ea]?r\w*(?:\s*[/|]\s*\w+)?[\s:;.]*")
_AFTER = re.compile(
    r"enerji ve besin|besin (?:ogeleri|deger|dagilim)|energy and|nutrition|muhafaza|saklama kosul|serin ve (?:kuru|rutubetsiz)"
    r"|kuru ve serin|dogrudan gunes|gunes isigi|tavsiye edilen tuketim|son tuketim|parti no|net miktar|isletme kayit|uretim yeri"
    r"|uretici firma|mensei|\bingredients\b|\bzutaten\b|\bingredientes\b|\b(?:ter|tar|tər)kib[iı]|[\u0400-\u04ff\u0600-\u06ff]{3}"
    r"|kullanim (?:sekli|onerisi)|hazirlan[iı]s|(?:ambalaj|paket)\w* acildiktan|buzdolab|\bt\.?e\.?t\.?t\b|g[iı]da [iı]sletme|\bisletmecisi"
    r"|\badres\b|\btel\s*[:.]|\bwww\b|e-?mail|hicbir cesidin|\b\d(?: ?\d){11,12}\b")
_FOREIGN_HEADING = re.compile(r"\b(?:ingredients|zutaten|ingredientes)\b[\s:;.]*")
_SHORT_TAIL = 60               # "… tuz. AZ LIFALIF YULAF -": what is left of the next heading
_STATEMENT = re.compile(r"eser miktar|\balerjen|\bicerebilir|\bicerir\b|\bbulunabilir\b")
_VERB = re.compile(r"\b(?:icerebilir|icerir|bulunabilir)\b")
_DENIED = re.compile(r"icermez|bulunmaz|\b(?:gluten|laktoz|sut|yumurta)s[iu]z\b")
_WORD = re.compile(r"[^\W\d_]{3,}")


@dataclass(frozen=True)
class PackText:
    ingredients_text: str | None
    statements: tuple[str, ...]        # "Eser miktarda süt içerebilir.", also when it stands apart from the list


def _plain(text):
    """Folded letter by letter, so a position in it is the same position in the text."""
    return "".join(folded if len(folded := fold(ch.lower() if ch not in "Iİ" else "i")) == 1 else " " for ch in text)


def _lists(text):
    plain = _plain(text)
    for heading in _HEADING.finditer(plain):
        end = _AFTER.search(plain, heading.end())
        found = text[heading.end():end.start() if end else None].strip()[:MAX_LIST]
        if _WORD.search(found):
            yield found


def clean_list(text):
    """The ingredient list inside a recorded text. People sometimes paste the whole back of the package into that field:
    other languages, the address of the factory, how to cook it. A text without such things comes back as it is.

    For the screen only. What it leaves out can still name an allergen, so the rules always read the whole text."""
    plain = _plain(text)
    if found := list(_lists(text)):
        best = max(found, key=len)
    else:
        end = _AFTER.search(plain)
        best = text[:end.start()].strip() if end else text
        if end and (foreign := _FOREIGN_HEADING.search(plain)):
            # "Chocolate drops for cakes. Ingredients: sugar, …": the list is on the side with the commas.
            stop = _AFTER.search(plain, foreign.end())
            after = text[foreign.end():stop.start() if stop else None].strip()
            best = after if after.count(",") > best.count(",") else best
        if not _WORD.search(best):
            return text
    if best == text.strip():
        return text
    head, stop, tail = best.rpartition(". ")
    return head + "." if stop and len(tail) < _SHORT_TAIL and "," not in tail else best


def statements_in(text):
    """The allergen statements of a recorded text, so the screen can show those that `clean_list` leaves out."""
    return tuple(dict.fromkeys(_statements(text)))


def _statements(text):
    """Sentences that say what is or may be inside. One may run over a few lines, and older lines are something else."""
    lines = []
    for part in re.split(r"\n+|(?<=[.!])\s+", text):
        lines = [*lines, part.strip()][-MAX_STATEMENT_LINES:]
        sentence = " ".join(filter(None, lines))
        if re.search(r"[.!]$", part.strip()) or _VERB.search(_plain(part)):
            plain = _plain(sentence)
            if (start := _STATEMENT.search(plain)) and _VERB.search(plain) and not _DENIED.search(plain):
                # "Alerjen Uyarısı: …" and "Eser miktarda …" begin the statement; a bare "… içerir" is kept from its line on.
                begin = start.start() if not _VERB.match(plain, start.start()) else 0
                said = sentence[begin:]
                # A sentence of the list itself starts after its heading, not with the name of the product.
                heading = _HEADING.search(_plain(said))
                yield said[heading.end():] if heading else said
            lines = []


def read_pack(texts):
    """`texts`: the words of each photo of one package."""
    found = [each for text in texts for each in _lists(text)]
    statements = dict.fromkeys(each for text in texts for each in _statements(text))
    return PackText(max(found, key=len, default=None), tuple(statements)[:MAX_STATEMENTS])
