"""The alias most similar to an expression: the answer of difflib.get_close_matches(n=1), found faster.

difflib compares the expression with every alias. Two facts known beforehand rule most of them out without changing the
answer: ratio = double the matching letters / both lengths, and letters that only one side has can never match."""
import difflib


class ClosestAlias:
    def __init__(self, aliases, cutoff):
        self.cutoff = cutoff
        self.by_length = {}
        for alias in dict.fromkeys(aliases):
            self.by_length.setdefault(len(alias), []).append((alias, _letters(alias)))

    def find(self, expression: str) -> str | None:
        matcher = difflib.SequenceMatcher()
        matcher.set_seq2(expression)
        length, letters = len(expression), _letters(expression)
        best = None
        for alias_length, aliases in self.by_length.items():
            total = length + alias_length
            if not total or _ratio(min(length, alias_length), total) < self.cutoff:
                continue
            for alias, alias_letters in aliases:
                possible = min(length - (letters & ~alias_letters).bit_count(), alias_length - (alias_letters & ~letters).bit_count())
                if _ratio(possible, total) < self.cutoff:
                    continue
                matcher.set_seq1(alias)
                if matcher.quick_ratio() >= self.cutoff and (score := matcher.ratio()) >= self.cutoff:
                    best = max(best, (score, alias)) if best else (score, alias)      # a tie goes to the later alias, as in difflib
        return best[1] if best else None


def _ratio(matches: int, total: int) -> float:
    return (matches + matches) / total


def _letters(text: str) -> int:
    """The set of letters as bits of one number, so two sets are compared in one step."""
    bits = 0
    for ch in set(text):
        bits |= 1 << ord(ch)
    return bits
