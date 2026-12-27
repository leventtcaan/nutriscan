"""Mention → concept: (1) E-number, (2) exact alias, (3) Turkish plural, (4) fuzzy alias; otherwise unknown.
Semantic candidate search (Qdrant) is a separate step for unknown mentions (docs/tasarim/05-esleme-hatti.md §4)."""
import csv
import difflib
import re
from dataclasses import dataclass, field

from .. import config
from .closest import ClosestAlias
from ..text import e_code, fold, load_patterns, normalize

UNRECOGNISED_METHODS = frozenset({"unknown", "ambiguous", "abstain"})
_NAMED_E_NUMBER = re.compile(r"(?P<name>.+?)[\s,:-]+(?P<code>e\s*-?\s*\d{3,4}[a-z]?)|(?P<code2>e\s*-?\s*\d{3,4}[a-z]?)[\s,:-]+(?P<name2>.+)")
LINK, LINK_SELF, NO_LINK = "IS_A", "IS_A_KENDISI", "YOK"      # ekip_ust_kavram.csv iliski; YOK: looked at, no link
SEMANTIC_METHOD = "semantic"     # accepted C5 match: may raise risk, never grants an exemption (rules/engine.py)


def _plain(norm: str) -> str:
    """Without Turkish letters and hyphens: "yer-fıstığı" and "yer fistigi" are the same spelling, not a guess."""
    return " ".join(fold(norm).replace("-", " ").split())


def _read_csv(path):
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))


@dataclass
class Match:
    concept_id: str = ""
    method: str = "unknown"        # e_code | exact | plural | fuzzy | function_label | noise | ambiguous | unknown | semantic | abstain
    score: float = 0.0
    alias: str = ""
    candidates: list = field(default_factory=list)
    scored_candidates: list = field(default_factory=list)

    @property
    def is_guess(self) -> bool:
        """Similar to a known spelling, not equal to it. A guess may raise a result, never support a positive one (D11)."""
        return self.method == "fuzzy" and self.score < 1.0


class Dictionary:
    def __init__(self, data_dir=None, fuzzy_cutoff=None):
        settings = config.thresholds(data_dir)
        if settings.semantic.enabled:     # The service needs the embedding model from #27 to run method B.
            raise ValueError("semantic.enabled = true requires service setup for semantic matching and an embedding model (#27)")
        self.fuzzy_cutoff = settings.fuzzy_cutoff if fuzzy_cutoff is None else fuzzy_cutoff
        self.concepts = {}
        for r in _read_csv(config.concepts_path(data_dir)):
            r["parents"] = [p for p in r["ust_kavramlar"].split("|") if p]
            self.concepts[r["kavram_id"]] = r
        # Team parents (drafts): links the OFF import lacks. They can only add rule targets, so they only raise risk;
        # kb validate rejects one that would open an exemption. LINK_SELF is not inherited by the concept's children.
        self._links, self._own_links = {}, {}
        team_parents = config.team_parents_path(data_dir)
        for r in _read_csv(team_parents) if team_parents.exists() else ():
            if r["iliski"] in (LINK, LINK_SELF):
                links = self._links if r["iliski"] == LINK else self._own_links
                links.setdefault(r["kavram_id"], []).append(r["ust_id"])
        self._english_names = {
            concept_id: " ".join((concept.get("ad_en") or "").casefold().split())
            for concept_id, concept in self.concepts.items()
        }
        self._specialisations = {}
        for concept_id, concept in self.concepts.items():
            if name := self._english_names[concept_id]:
                for parent in concept["parents"]:
                    self._specialisations.setdefault((name, parent), set()).add(concept_id)
        self.index = {}       # normalised alias → concept ids (Turkish aliases first)
        rows = _read_csv(config.aliases_path(data_dir))
        team = config.team_aliases_path(data_dir)     # team Turkish aliases (K8 step 3); all still drafts, see audit B3
        if team.exists():
            rows += _read_csv(team)
        for r in sorted(rows, key=lambda r: r["dil"] != "tr"):
            self.index.setdefault(normalize(r["metin"]), []).append(r["kavram_id"])
        self.keys_tr = [normalize(r["metin"]) for r in rows if r["dil"] == "tr"]
        self.keys_all = list(self.index)
        self.folded = {}      # the same spellings without Turkish letters → every concept that shares the folded form
        for alias, concept_ids in self.index.items():
            self.folded.setdefault(_plain(alias), []).extend(concept_ids)
        self.spelling = {}    # folded form → the spelling to show: a Turkish one with its letters, else the first
        for alias in [key for key in self.keys_tr if _plain(key) != key] + self.keys_all:
            self.spelling.setdefault(_plain(alias), alias)
        self.closest_tr, self.closest_all, self.closest_folded = (
            ClosestAlias([key for key in keys if len(key) >= config.FUZZY_MIN_LETTERS], self.fuzzy_cutoff)
            for keys in (self.keys_tr, self.keys_all, map(_plain, self.keys_tr)))

    def specialise(self, concept_id: str, child_concept_ids: list[str]) -> str:
        if len(child_concept_ids) != 1:
            return concept_id
        head_name = self._english_names.get(concept_id)
        child_name = self._english_names.get(child_concept_ids[0])
        if head_name and child_name:
            candidates = self._specialisations.get((f"{child_name} {head_name}", concept_id))
            if candidates and len(candidates) == 1:
                return next(iter(candidates))
        return concept_id

    def names_source(self, concept_id: str, source_id: str) -> bool:
        """Does the concept's own name say this source? "wheat glucose syrup" says wheat, not barley."""
        source = self._english_names.get(source_id, "").split()
        return bool(source) and set(source) <= set(self._english_names.get(concept_id, "").split())

    def ancestors(self, concept_id):
        seen = []
        stack = [*self.concepts.get(concept_id, {}).get("parents", []), *self._links.get(concept_id, []),
                 *self._own_links.get(concept_id, [])]
        while stack:
            p = stack.pop()
            if p in self.concepts and p not in seen:
                seen.append(p)
                stack.extend([*self.concepts[p]["parents"], *self._links.get(p, [])])
        return seen

    def name(self, concept_id):
        c = self.concepts.get(concept_id, {})
        return c.get("ad_tr") or c.get("ad_en") or concept_id

    def _match_alias(self, alias: str, method: str, score: float, index=None) -> Match:
        candidates = sorted(set((index or self.index)[alias]))
        if index is self.folded:
            alias = self.spelling[alias]
        if len(candidates) > 1:
            return Match(method="ambiguous", alias=alias, candidates=candidates)
        return Match(candidates[0], method, score, alias)

    def match(self, norm: str) -> Match:
        patterns = load_patterns()
        if patterns.noise.fullmatch(norm):
            return Match(method="noise")          # "6", "12", "b" — split leftovers, not ingredients
        code = e_code(norm)
        if code and code not in self.concepts and code[-1] in "IVX" and code[:-1] in self.concepts:
            code = code[:-1]                      # "e 341 ii": the first roman numeral was read as a letter suffix
        if code and code in self.concepts:
            return Match(code, "e_code", 1.0, norm)
        if norm in self.index:
            return self._match_alias(norm, "exact", 1.0)
        if norm not in patterns.plural_exceptions:
            stem = patterns.plural_suffix.sub("", norm)
            if stem in self.index:
                return self._match_alias(stem, "plural", 1.0)
        if code is not None:
            return Match()
        if named := _NAMED_E_NUMBER.fullmatch(norm):       # "aspartam e951": the name and the code say the same thing
            code = e_code(named["code"] or named["code2"])
            if code in self.concepts and code in self.folded.get(_plain(named["name"] or named["name2"]), []):
                return Match(code, "e_code", 1.0, norm)
        bare = " ".join(patterns.qualifier.sub(" ", norm).split())     # "değişen miktarlarda palm" → "palm"
        if bare and bare != norm and (found := self.match(bare)).concept_id:
            return found
        # A reader without Turkish returns "Bugday Unu". Reported as fuzzy with score 1.0: never certain, so it opens no
        # exemption by inference (pipeline.CERTAIN_HEAD_METHODS); two concepts that share the folded form are ambiguous.
        folded = _plain(norm)
        for form in (folded, patterns.plural_suffix.sub("", folded)):
            if form in self.folded:
                return self._match_alias(form, "fuzzy", 1.0, self.folded)
        searches = [(norm, self.closest_tr, self.index), (norm, self.closest_all, self.index)]
        if fold(norm) == norm:    # only a text without Turkish letters: folding "sütü" would bring it closer to "suyu"
            searches.append((folded, self.closest_folded, self.folded))
        for query, closest, index in searches:
            if close := closest.find(query):
                ratio = difflib.SequenceMatcher(None, query, close).ratio()
                return self._match_alias(close, "fuzzy", round(ratio, config.MATCH_SCORE_DECIMALS), index)
        return Match()
