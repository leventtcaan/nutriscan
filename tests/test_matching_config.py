"""Matching settings live in files, not in code (issue #19; audit C1/C6/C8, docs/tasarim/10-calisma-duzeni.md).

Two kinds of checks:
- a source scan of C3 (text.py) and C4 (matching/): no data-file name, no threshold, no Turkish word list in the code;
- the loader of data/config/esikler.toml: every matching setting comes from the file and a wrong value stops loading
  instead of being guessed (red line 3: an unknown setting must not quietly change an outcome).
"""
import ast
import os
import re
import tomllib
import pathlib
import tempfile
import unittest
from unittest import mock

from nutriscan import config, text
from nutriscan.matching.lexical import Dictionary

SERVICE = pathlib.Path(config.__file__).resolve().parent
C3_C4_SOURCES = [SERVICE / "text.py", *sorted((SERVICE / "matching").glob("*.py"))]
TURKISH_LETTERS = set("çğıöşüÇĞİÖŞÜ")
# The Turkish alphabet itself (I→ı, İ→i casing and the ASCII folding of headers) is orthography, not a setting.
ALPHABET_TABLES = {"_TR_LOWER", "_TR_ASCII"}

VALID = """
fuzzy_cutoff = 0.88

[semantic]
enabled = false
top_k = 5
"""


def _docstring_nodes(tree):
    nodes = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and node.body:
            first = node.body[0]
            if isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant) and isinstance(first.value.value, str):
                nodes.add(id(first.value))
    return nodes


MODEL_ID = re.compile(r"^[\w.-]+/[\w.-]+$")      # "sentence-transformers/LaBSE": a model name is a setting too


def _group_index_ids(tree):
    """Regex group numbers (match.group(2)) name a part of a pattern, not a setting."""
    return {id(arg) for node in ast.walk(tree)
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "group"
            for arg in node.args}


def hardcoded_settings(path):
    """(line, value) for every number other than 0/1, every data-file name and every model id in a source file."""
    found = []
    tree = ast.parse(path.read_text(encoding="utf-8"))
    groups = _group_index_ids(tree)
    for node, _ in _constants(path, tree):
        value = node.value
        if isinstance(value, bool) or id(node) in groups:
            continue
        if isinstance(value, (int, float)) and value not in (0, 1):
            found.append((node.lineno, value))
        elif isinstance(value, str) and (value.lower().endswith((".csv", ".toml", ".json"))
                                         or "sozluk" in value.lower() or "config/" in value.lower()
                                         or MODEL_ID.fullmatch(value)):
            found.append((node.lineno, value))
    return sorted(found, key=lambda item: item[0])


def _constants(path, tree=None):
    """(constant node, name of the module-level assignment it sits in or '') for every literal outside docstrings."""
    tree = tree or ast.parse(path.read_text(encoding="utf-8"))
    docstrings = _docstring_nodes(tree)
    owners = {}
    for statement in tree.body:
        if isinstance(statement, ast.Assign):
            names = {t.id for t in statement.targets if isinstance(t, ast.Name)}
            for node in ast.walk(statement):
                owners[id(node)] = next(iter(names), "")
    return [(node, owners.get(id(node), "")) for node in ast.walk(tree)
            if isinstance(node, ast.Constant) and id(node) not in docstrings]


class SourceScanTest(unittest.TestCase):
    """The acceptance scan of #19: "rg taramasında C3/C4'te sabit yok"."""

    def test_scan_covers_text_and_matching(self):
        names = {p.name for p in C3_C4_SOURCES}
        self.assertTrue({"text.py", "lexical.py"} <= names, names)

    def test_no_number_file_name_or_model_id_in_c3_c4(self):
        """Only 0 and 1 may appear (no match / exact match, n=1 best candidate, x[-1]): they are definitions."""
        for path in C3_C4_SOURCES:
            with self.subTest(file=path.name):
                self.assertEqual(hardcoded_settings(path), [], "settings belong in config.py / esikler.toml")

    def test_the_scan_finds_planted_settings(self):
        """The scan itself must not be blind (a docstring mention and a regex group number are not settings)."""
        with tempfile.TemporaryDirectory() as tmp:
            planted = pathlib.Path(tmp) / "planted.py"
            planted.write_text('"""Doc mentions kavram.csv and 0.88."""\nCUT = 0.88\nF = "sozluk/kavram.csv"\n'
                               'OK = round(r, 3) + x[-1] + m.group(2)\nMODEL = "sentence-transformers/LaBSE"\n'
                               "c = close(a, b, cutoff=0.5)\nD = root / \"SOZLUK\"\n", encoding="utf-8")
            self.assertEqual(hardcoded_settings(planted), [(2, 0.88), (3, "sozluk/kavram.csv"), (4, 3),
                                                           (5, "sentence-transformers/LaBSE"), (6, 0.5), (7, "SOZLUK")])

    def test_no_turkish_word_in_c3_c4(self):
        for path in C3_C4_SOURCES:
            for node, owner in _constants(path):
                if isinstance(node.value, str) and TURKISH_LETTERS & set(node.value) and owner not in ALPHABET_TABLES:
                    self.fail(f"{path.name}:{node.lineno} {node.value!r}: Turkish words belong in "
                              f"data/sozluk/dil_kaliplari.toml")

    def test_no_language_pattern_word_in_c3_c4(self):
        """ASCII-only words ("veya", "glutensiz") have no Turkish letter: compare against the pattern file itself."""
        with config.patterns_path().open("rb") as f:
            values = tomllib.load(f)
        values.pop("noise_extra_letters")
        foreign = [p for table in values.pop("foreign").values() for v in table.values() for p in v]
        phrases = foreign + [p for v in values.values() for p in (v if isinstance(v, list) else sum(v.values(), []))]
        vocabulary = {w for p in phrases for w in re.findall(r"[^\W\d_]+", text.normalize(p)) if len(w) > 2}
        vocabulary -= {w for key in values for w in key.split("_")}     # "may_contain_verbs" is a field name, not a pattern
        vocabulary -= {"and", "non"}               # the error messages are English
        self.assertIn("veya", vocabulary)
        for path in C3_C4_SOURCES:
            for node, owner in _constants(path):
                if isinstance(node.value, str) and owner not in ALPHABET_TABLES:
                    words = set(re.findall(r"[^\W\d_]+", text.normalize(node.value)))
                    with self.subTest(file=path.name, line=node.lineno):
                        self.assertFalse(words & vocabulary, "language patterns belong in data/sozluk/dil_kaliplari.toml")

    def test_alphabet_tables_hold_letters_only(self):
        """The allowed exception must stay an alphabet: single letters, no words hidden in it."""
        self.assertTrue(all(len(k) == 1 and len(v) == 1 for k, v in
                            ((chr(a), b) for a, b in text._TR_LOWER.items())))
        self.assertTrue(all(isinstance(v, int) for v in text._TR_ASCII.values()))


class DataFilePathsTest(unittest.TestCase):
    def test_dictionary_files_are_named_once_in_config(self):
        root = pathlib.Path("/tmp/kb")
        self.assertEqual(config.concepts_path(root), root / "sozluk" / "kavram.csv")
        self.assertEqual(config.aliases_path(root), root / "sozluk" / "esanlamli.csv")
        self.assertEqual(config.team_aliases_path(root), root / "sozluk" / "ekip_esanlamli.csv")
        self.assertEqual(config.patterns_path(root), root / "sozluk" / "dil_kaliplari.toml")

    def test_paths_follow_data_dir_by_default(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, {"NUTRISCAN_DATA_DIR": tmp}):
            for path in (config.concepts_path(), config.aliases_path(), config.team_aliases_path(),
                         config.patterns_path()):
                self.assertEqual(path.parents[1], pathlib.Path(tmp))

    def test_text_keeps_the_relative_patterns_name_for_the_validator(self):
        # kb/validate.py reports problems against this relative name; it must point at the same file.
        self.assertEqual(config.data_dir() / text.PATTERNS_FILE, config.patterns_path())

    def test_dictionary_reads_the_configured_files(self):
        real = config.data_dir()
        with tempfile.TemporaryDirectory() as tmp:
            moved = pathlib.Path(tmp) / "concepts.csv"
            moved.write_bytes(config.concepts_path(real).read_bytes())
            with mock.patch.object(config, "concepts_path", return_value=moved) as concepts:
                Dictionary(real)
            concepts.assert_called_once_with(real)

    def test_dictionary_reads_the_configured_alias_files(self):
        real = config.data_dir()
        with mock.patch.object(config, "aliases_path", wraps=config.aliases_path) as aliases, \
                mock.patch.object(config, "team_aliases_path", wraps=config.team_aliases_path) as team:
            Dictionary(real)
        aliases.assert_called_once_with(real)
        team.assert_called_once_with(real)

    def test_patterns_are_loaded_from_the_configured_file(self):
        with mock.patch.object(config, "patterns_path", wraps=config.patterns_path) as patterns:
            text.reload_patterns()
            try:
                text.load_patterns()
            finally:
                text.reload_patterns()
        patterns.assert_called_once_with()


class ThresholdsFileTest(unittest.TestCase):
    def load(self, body):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "esikler.toml"
            path.write_text(body, encoding="utf-8")
            return config.load_thresholds(path)

    def test_repository_file_keeps_baseline_method_a(self):
        t = config.thresholds()
        self.assertEqual(t.fuzzy_cutoff, 0.88)
        self.assertIs(t.semantic.enabled, False)          # method A: semantic search off (05 §1)
        self.assertEqual(t.semantic.top_k, 5)             # "Qdrant top-5" (05 §4)
        self.assertIsNone(t.semantic.tau)                 # chosen only on the development set (#27)
        self.assertIsNone(t.semantic.delta)
        self.assertIsNone(t.semantic.model)
        self.assertIsNone(t.semantic.revision)

    def test_valid_file_loads(self):
        t = self.load(VALID)
        self.assertEqual((t.fuzzy_cutoff, t.semantic.enabled, t.semantic.top_k), (0.88, False, 5))

    def test_enabled_semantic_needs_every_fixed_value(self):
        full = VALID.replace("enabled = false", 'enabled = true\nmodel = "m"\nrevision = "r"\ntau = 0.8\ndelta = 0.05')
        t = self.load(full)
        self.assertEqual((t.semantic.model, t.semantic.revision, t.semantic.tau, t.semantic.delta),
                         ("m", "r", 0.8, 0.05))
        for key in ("model", "revision", "tau", "delta"):
            body = "\n".join(line for line in full.splitlines() if not line.startswith(f"{key} ="))
            with self.subTest(missing=key), self.assertRaisesRegex(ValueError, key):
                self.load(body)

    def test_wrong_values_stop_loading(self):
        cases = {
            "fuzzy_cutoff = 0": VALID.replace("0.88", "0"),
            "fuzzy_cutoff = 1.5": VALID.replace("0.88", "1.5"),
            "fuzzy_cutoff text": VALID.replace("0.88", '"0.88"'),
            "fuzzy_cutoff bool": VALID.replace("0.88", "true"),
            "enabled text": VALID.replace("enabled = false", 'enabled = "false"'),
            "top_k = 1": VALID.replace("top_k = 5", "top_k = 1"),
            "top_k float": VALID.replace("top_k = 5", "top_k = 5.0"),
            "top_k bool": VALID.replace("top_k = 5", "top_k = true"),
            "tau = 0": VALID + "tau = 0\n",
            "tau = 1.2": VALID + "tau = 1.2\n",
            "delta = -0.1": VALID + "delta = -0.1\n",
            "delta = 1": VALID + "delta = 1\n",
            "model blank": VALID + 'model = " "\n',
            "unknown key": VALID + "tua = 0.8\n",
            "semantic not a table": VALID.replace("[semantic]\nenabled = false\ntop_k = 5", "semantic = 5"),
            "unknown top key": VALID.replace("fuzzy_cutoff", "fuzy_cutoff = 0.9\nfuzzy_cutoff"),
        }
        for name, body in cases.items():
            with self.subTest(name), self.assertRaises(ValueError):
                self.load(body)

    def test_unknown_key_is_named_with_its_table(self):
        with self.assertRaisesRegex(ValueError, r"semantic\.tua"):
            self.load(VALID + "tua = 0.8\n")

    def test_missing_settings_stop_loading(self):
        for name, body in {"no fuzzy_cutoff": VALID.replace("fuzzy_cutoff = 0.88", ""),
                           "no semantic table": "fuzzy_cutoff = 0.88\n",
                           "no enabled": VALID.replace("enabled = false", ""),
                           "no top_k": VALID.replace("top_k = 5", "")}.items():
            with self.subTest(name), self.assertRaises(ValueError):
                self.load(body)

    def test_freeze_record_keys_are_accepted(self):
        """04 §3.2: the file later also records when and on which development split the values were fixed."""
        t = self.load('fixed_on = 2026-12-10\ndev_split_sha256 = "ab"\n' + VALID)
        self.assertEqual(t.fuzzy_cutoff, 0.88)

    def test_edges_are_accepted(self):
        self.assertEqual(self.load(VALID.replace("0.88", "1")).fuzzy_cutoff, 1.0)
        self.assertEqual(self.load(VALID + "tau = 1\ndelta = 0\n").semantic.delta, 0.0)

    def test_thresholds_reads_the_data_dir_file(self):
        with mock.patch.object(config, "load_thresholds", wraps=config.load_thresholds) as load:
            config.thresholds()
        load.assert_called_once_with(config.thresholds_path())

    def test_nan_cutoff_stops_loading(self):
        with self.assertRaisesRegex(ValueError, "fuzzy_cutoff"):
            self.load(VALID.replace("0.88", "nan"))

    def test_matcher_refuses_method_b_until_semantic_search_exists(self):
        """Red line 3 / 05 §1: a run configured as method B must not quietly produce method A results."""
        on = self.load(VALID.replace("enabled = false",
                                     'enabled = true\nmodel = "m"\nrevision = "r"\ntau = 0.8\ndelta = 0.05'))
        for cutoff in (None, 0.9):
            with self.subTest(cutoff=cutoff), mock.patch.object(config, "thresholds", return_value=on), \
                    self.assertRaisesRegex(ValueError, "semantic"):
                Dictionary(fuzzy_cutoff=cutoff)

    def test_dictionary_reads_its_settings_from_the_folder_it_was_given(self):
        """Dictionary(data_dir=X) used X's concepts but the repository's esikler.toml: one setting from each place."""
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            (root / "sozluk").mkdir()
            (root / "config").mkdir()
            (root / "sozluk" / "kavram.csv").write_text(
                "kavram_id,tur,ad_tr,ad_en,e_kodu,wikidata,ust_kavramlar,kaynak\n"
                "X:bugday,bilesen,buğday,wheat,,,,test\n", encoding="utf-8")
            (root / "sozluk" / "esanlamli.csv").write_text(
                "kavram_id,metin,dil,iliski,kaynak\nX:bugday,buğday,tr,SAME_AS,test\n", encoding="utf-8")
            (root / "config" / "esikler.toml").write_text(VALID.replace("0.88", "0.5"), encoding="utf-8")
            dictionary = Dictionary(data_dir=root)
            self.assertEqual(dictionary.fuzzy_cutoff, 0.5)
            match = dictionary.match("buğxyz")          # ratio 0.5 with "buğday": accepted only by the folder's 0.5
            self.assertEqual((match.method, match.concept_id), ("fuzzy", "X:bugday"))
            (root / "config" / "esikler.toml").write_text(VALID.replace(
                "enabled = false", 'enabled = true\nmodel = "m"\nrevision = "r"\ntau = 0.8\ndelta = 0.05'),
                encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "semantic"):     # the method-B guard reads the same folder
                Dictionary(data_dir=root)

    def test_thresholds_path_follows_a_given_folder(self):
        other = pathlib.Path("/elsewhere")
        self.assertEqual(config.thresholds_path(other), other / "config" / "esikler.toml")

    def test_fuzzy_score_precision_comes_from_config(self):
        with mock.patch.object(config, "MATCH_SCORE_DECIMALS", 1):
            self.assertEqual(Dictionary().match("buğdayy").score, 0.9)     # ratio 0.923…
        self.assertEqual(Dictionary().match("buğdayy").score, 0.923)

    def test_dictionary_takes_its_cutoff_from_the_file(self):
        with mock.patch.object(config, "thresholds", return_value=self.load(VALID.replace("0.88", "0.5"))):
            self.assertEqual(Dictionary().fuzzy_cutoff, 0.5)


if __name__ == "__main__":
    unittest.main()
