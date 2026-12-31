"""Mention → concept: (1) E-number, (2) exact alias, (3) Turkish plural, (4) fuzzy alias; otherwise unknown.
Semantic candidate search (Qdrant) is a separate step for unknown mentions (docs/tasarim/05-esleme-hatti.md §4)."""
import copy
import csv
import difflib
import functools
import re
from dataclasses import dataclass, field, replace

from .. import config
from .closest import ClosestAlias
from ..text import e_code, fold, load_patterns, normalize

# "function_label" is a head nobody has read: that it names the job of its E-numbers is a guess from its place ("arpa şehriye
# (E300)" has the same shape). The jobs we know ("renklendirici") are concepts of their own.
UNRECOGNISED_METHODS = frozenset({"unknown", "ambiguous", "abstain", "function_label"})
_NAMED_E_NUMBER = re.compile(r"(?P<name>.+?)[\s,:-]+(?P<code>e\s*-?\s*\d{3,4}[a-z]?)|(?P<code2>e\s*-?\s*\d{3,4}[a-z]?)[\s,:-]+(?P<name2>.+)")
LINK, LINK_SELF, NO_LINK = "IS_A", "IS_A_KENDISI", "YOK"      # ekip_ust_kavram.csv iliski; YOK: looked at, no link
SEMANTIC_METHOD = "semantic"     # accepted C5 match: may raise risk, never grants an exemption (rules/engine.py)


def _plain(norm: str) -> str:
    """Without Turkish letters and hyphens: "yer-fıstığı" and "yer fistigi" are the same spelling, not a guess."""
    return " ".join(fold(norm).replace("-", " ").split())


def _read_csv(path):
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))


@functools.cache
def _foreign_names(path, changed_at):
    """(spelling, without its letters, language, concept) of every foreign name; 50,000 rows, so a file is read once."""
    return [(norm, _plain(norm), r["dil"], r["kavram_id"]) for r in _read_csv(path) for norm in [normalize(r["metin"])]]


def is_reviewed(row) -> bool:
    """K8 step 3: a team row is active only after two different people reviewed it (as in kb validate)."""
    first, second = ((row.get(key) or "").strip().casefold() for key in ("onaylayan_1", "onaylayan_2"))
    return row["durum"].strip() == config.ACTIVE_ALIAS_STATUS and bool(first) and bool(second) and first != second


@dataclass
class Match:
    concept_id: str = ""
    method: str = "unknown"        # e_code | exact | plural | fuzzy | function_label | noise | ambiguous | unknown | semantic | abstain
    score: float = 0.0
    alias: str = ""
    candidates: list = field(default_factory=list)
    scored_candidates: list = field(default_factory=list)
    foreign: bool = False          # read through a name in another language than Turkish or English

    @property
    def is_guess(self) -> bool:
        """Similar to a known spelling, not equal to it. A guess may raise a result, never support a positive one (D11)."""
        return self.method == "fuzzy" and self.score < 1.0


class Dictionary:
    def __init__(self, data_dir=None, fuzzy_cutoff=None, include_drafts=True):
        """include_drafts=False leaves out every team row that two people have not reviewed; a server runs that way."""
        self.include_drafts = include_drafts
        settings = config.thresholds(data_dir)
        if settings.semantic.enabled:     # The service needs the embedding model from #27 to run method B.
            raise ValueError("semantic.enabled = true requires service setup for semantic matching and an embedding model (#27)")
        self.fuzzy_cutoff = settings.fuzzy_cutoff if fuzzy_cutoff is None else fuzzy_cutoff
        self._team_names = {r["kavram_id"]: r["ad_tr"] for r in self._team_rows(config.team_names_path(data_dir))}
        self.concepts = {}
        left_out = set()
        for r in _read_csv(config.concepts_path(data_dir)):
            if not include_drafts and r["kaynak"].startswith(config.TEAM_SOURCE_PREFIX) and r["kavram_id"] not in self._team_names:
                left_out.add(r["kavram_id"])      # a concept the team added is reviewed together with its name
                continue
            r["parents"] = [p for p in r["ust_kavramlar"].split("|") if p]
            self.concepts[r["kavram_id"]] = r
        # Team parents (drafts): links the OFF import lacks. They can only add rule targets, so they only raise risk;
        # kb validate rejects one that would open an exemption. LINK_SELF is not inherited by the concept's children.
        # A link left out because it waits for review still says "nobody has settled this yet": see link_pending.
        self._links, self._own_links = {}, {}
        self._pending, self._own_pending = set(), set()
        for r in self._team_rows(config.team_parents_path(data_dir), keep_all=True):
            if r["iliski"] in (LINK, LINK_SELF) and not (include_drafts or is_reviewed(r)):
                (self._pending if r["iliski"] == LINK else self._own_pending).add(r["kavram_id"])
            elif r["iliski"] in (LINK, LINK_SELF):
                links = self._links if r["iliski"] == LINK else self._own_links
                links.setdefault(r["kavram_id"], []).append(r["ust_id"])
        # What each concept can come from, as a language model sees it (data/uret_kaynak.py). No rule reads it.
        path = config.possible_sources_path(data_dir)
        self.possible_sources = {r["kavram_id"]: [code for code in r["kaynaklar"].split("|") if code]
                                 for r in (_read_csv(path) if path.exists() else [])}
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
        rows += self._team_rows(config.team_aliases_path(data_dir))     # team Turkish aliases (K8 step 3)
        rows = [r for r in rows if r["kavram_id"] not in left_out]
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
        # Names on imported packs. Asked last, spelling for spelling and never by similarity, so they cannot change how a
        # Turkish or English word is read.
        self.foreign, self.foreign_folded = {}, {}
        path = config.foreign_aliases_path(data_dir)
        for norm, plain, language, concept_id in _foreign_names(path, path.stat().st_mtime_ns) if path.exists() else []:
            if concept_id in self.concepts and norm not in self.index:
                self.foreign.setdefault(norm, []).append((language, concept_id))
                self.foreign_folded.setdefault(plain, []).append((language, concept_id))
        self.languages = frozenset(language for names in self.foreign.values() for language, _ in names)
        self.closest_tr, self.closest_all, self.closest_folded = (
            ClosestAlias([key for key in keys if len(key) >= config.FUZZY_MIN_LETTERS], self.fuzzy_cutoff)
            for keys in (self.keys_tr, self.keys_all, map(_plain, self.keys_tr)))

    def _team_rows(self, path, keep_all=False):
        rows = _read_csv(path) if path.exists() else []
        return [r for r in rows if keep_all or self.include_drafts or is_reviewed(r)]

    def link_pending(self, concept_id: str) -> bool:
        """A parent link of this concept waits for review. The rules cannot see where it leads, so the concept never
        supports a positive result (red line 3): rye flour without its link to rye would look harmless."""
        return concept_id in self._own_pending or not self._pending.isdisjoint({concept_id, *self.ancestors(concept_id)})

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

    def name_tr(self, concept_id) -> str | None:
        """The Turkish name, or None: an English name is never passed off as Turkish."""
        return self._team_names.get(concept_id) or self.concepts.get(concept_id, {}).get("ad_tr") or None

    def name(self, concept_id):
        """For reports: any name there is."""
        c = self.concepts.get(concept_id, {})
        return self.name_tr(concept_id) or c.get("ad_en") or concept_id

    def _match_alias(self, alias: str, method: str, score: float, index=None) -> Match:
        candidates = sorted(set((index or self.index)[alias]))
        if index is self.folded:
            alias = self.spelling[alias]
        if len(candidates) > 1:
            return Match(method="ambiguous", alias=alias, candidates=candidates)
        return Match(candidates[0], method, score, alias)

    def for_label(self, norms: list[str]) -> "Dictionary":
        """This dictionary with only the foreign languages the label is written in. A single foreign name on a Turkish label
        is chance: "Son tüketim tarihi" is not the French "son" (bran). So a language counts when two different names of it
        are on the label, or when the label has no Turkish or English name at all."""
        counts, known = {}, False
        for norm in set(norms):
            if norm in self.index:
                known = True
            for language in {language for language, _ in self.foreign.get(norm, [])}:
                counts[language] = counts.get(language, 0) + 1
        found = frozenset(language for language, count in counts.items() if count > 1 or not known)
        # `match` may be a caller's own bounded or cached version, so it is asked first and only foreign readings are redone.
        first, again, view = self.match, {}, copy.copy(self)

        def match(norm: str) -> Match:
            if not (reading := first(norm)).foreign:
                return reading
            if norm not in again:
                again[norm] = self.match_in(norm, found)
            return again[norm]

        view.match = match
        return view

    @staticmethod
    def _foreign(index, alias: str, languages: frozenset) -> list[str]:
        return [concept_id for language, concept_id in index.get(alias, []) if language in languages]

    def _match_foreign(self, alias: str, method: str, index, languages: frozenset) -> Match:
        """One spelling can name two foods in two languages, or a food and its own kind ("Milch": milk, cow's milk). When
        one of them is above all the others, the word says at least that much. The source also lists some additives twice, as
        an E-number and as a food; then the one that the English name means here is taken."""
        candidates = sorted(set(self._foreign(index, alias, languages)))
        if len(candidates) > 1:
            meant = {found for c in candidates for found in self.index.get(normalize(self.concepts[c]["ad_en"] or ""), [])}
            candidates = sorted(meant.intersection(candidates)) if len(meant.intersection(candidates)) == 1 else candidates
        shared = [c for c in candidates if all(c == other or c in self.ancestors(other) for other in candidates)]
        if len(candidates) > 1 and not shared:
            return Match(method="ambiguous", alias=alias, candidates=candidates, foreign=True)
        return Match(shared[0], method, 1.0, alias, foreign=True)

    def match(self, norm: str) -> Match:
        return self.match_in(norm, self.languages)

    def match_in(self, norm: str, languages: frozenset) -> Match:
        """`languages`: which foreign names count; Turkish and English always do."""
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
        if bare and bare != norm and (found := self.match_in(bare, languages)).concept_id:
            return found
        # A reader without Turkish returns "Bugday Unu". Reported as fuzzy with score 1.0: never certain, so it opens no
        # exemption by inference (pipeline.CERTAIN_HEAD_METHODS); two concepts that share the folded form are ambiguous.
        folded = _plain(norm)
        for form in (folded, patterns.plural_suffix.sub("", folded)):
            if form in self.folded:
                return self._match_alias(form, "fuzzy", 1.0, self.folded)
        if self._foreign(self.foreign, norm, languages):
            return self._match_foreign(norm, "exact", self.foreign, languages)
        if self._foreign(self.foreign_folded, folded, languages):
            return self._match_foreign(folded, "fuzzy", self.foreign_folded, languages)
        if self._foreign(self.foreign, single := patterns.foreign_plural.sub("", norm), languages):
            return self._match_foreign(single, "plural", self.foreign, languages)
        kind, _, substance = norm.partition(" ")         # "emulgator lecithine": the class, then the substance
        if substance and languages and any(self.concepts[c]["tur"] == config.CLASS_CONCEPT_TYPE
                                           for name in (kind, patterns.foreign_plural.sub("", kind))
                                           for c in [*self.index.get(name, []), *self._foreign(self.foreign, name, languages)]):
            if (found := self.match_in(substance, languages)).concept_id and not found.is_guess:
                return replace(found, foreign=True)
        searches = [(norm, self.closest_tr, self.index), (norm, self.closest_all, self.index)]
        if fold(norm) == norm:    # only a text without Turkish letters: folding "sütü" would bring it closer to "suyu"
            searches.append((folded, self.closest_folded, self.folded))
        for query, closest, index in searches:
            if close := closest.find(query):
                ratio = difflib.SequenceMatcher(None, query, close).ratio()
                return self._match_alias(close, "fuzzy", round(ratio, config.MATCH_SCORE_DECIMALS), index)
        return Match()
