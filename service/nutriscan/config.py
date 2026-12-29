"""Where data lives and which thresholds apply. Nothing else in the package hardcodes a path or a threshold."""
import math
import os
import pathlib
import tomllib
from dataclasses import dataclass

_REPO_DATA = pathlib.Path(__file__).resolve().parents[2] / "data"
_DEFAULT_RULES_FILE = "kurallar.csv"
CONCEPTS_FILE = "sozluk/kavram.csv"
ALIASES_FILE = "sozluk/esanlamli.csv"
FOREIGN_ALIASES_FILE = "sozluk/yabanci_esanlamli.csv"
TEAM_ALIASES_FILE = "sozluk/ekip_esanlamli.csv"
TEAM_NAMES_FILE = "sozluk/ekip_ad.csv"
TEAM_PARENTS_FILE = "sozluk/ekip_ust_kavram.csv"
POSSIBLE_SOURCES_FILE = "sozluk/olasi_kaynak.csv"
PATTERNS_FILE = "sozluk/dil_kaliplari.toml"
THRESHOLDS_FILE = "config/esikler.toml"
WARNING_VERB_MAX_EDITS = 2        # "ierebili" still reads as "içerebilir": a missed warning is worse than an extra one
FUZZY_MIN_LETTERS = 6              # aliases shorter than this are never guessed: "eker" is not "şeker". Six keeps "fındık", "buğday"
MATCH_SCORE_DECIMALS = 3          # digits kept in a score shown in the response
MAX_REPORTED_CANDIDATES = 5
TEAM_SOURCE_PREFIX = "ekip"        # kavram.csv kaynak of a row the team added; that table has no review columns yet
ACTIVE_ALIAS_STATUS = "etkin"
CLASS_CONCEPT_TYPE = "katki_sinifi"               # kavram.csv tur of a job such as "emulsifier", not a substance
SINGLE_SUBSTANCE_CONCEPT_TYPE = "katki_maddesi"   # kavram.csv tur of one named substance (E-number)
QDRANT_UPSERT_BATCH = 256
COLLECTION_MODEL_PATTERN = r"[a-z0-9-]+"
COLLECTION_SHA8_PATTERN = r"[0-9a-f]{8}"
COLLECTION_NAME_FORMAT = "aliases__{model}__{sha8}"
UUID_HEX_LENGTH = 32
JSON_MEDIA_TYPE = "application/json"


def qdrant_url() -> str:
    return os.environ.get("NUTRISCAN_QDRANT_URL", "http://127.0.0.1:6333")


def qdrant_timeout_seconds() -> float:
    timeout = float(os.environ.get("NUTRISCAN_QDRANT_TIMEOUT_SECONDS", "1.0"))
    if not math.isfinite(timeout) or timeout <= 0:
        raise ValueError("NUTRISCAN_QDRANT_TIMEOUT_SECONDS must be a positive finite number")
    return timeout


@dataclass(frozen=True)
class SemanticSettings:
    enabled: bool
    top_k: int
    model: str | None
    revision: str | None
    tau: float | None
    delta: float | None


@dataclass(frozen=True)
class Thresholds:
    fuzzy_cutoff: float
    semantic: SemanticSettings


def data_dir() -> pathlib.Path:
    """Knowledge-base folder; NUTRISCAN_DATA_DIR overrides the repository's data/ folder."""
    return pathlib.Path(os.environ.get("NUTRISCAN_DATA_DIR", _REPO_DATA))


def _data_path(file_name: str, root: str | pathlib.Path | None) -> pathlib.Path:
    return (data_dir() if root is None else pathlib.Path(root)) / file_name


def concepts_path(data_dir=None) -> pathlib.Path:
    return _data_path(CONCEPTS_FILE, data_dir)


def aliases_path(data_dir=None) -> pathlib.Path:
    return _data_path(ALIASES_FILE, data_dir)


def foreign_aliases_path(data_dir=None) -> pathlib.Path:
    return _data_path(FOREIGN_ALIASES_FILE, data_dir)


def team_aliases_path(data_dir=None) -> pathlib.Path:
    return _data_path(TEAM_ALIASES_FILE, data_dir)


def team_names_path(data_dir=None) -> pathlib.Path:
    return _data_path(TEAM_NAMES_FILE, data_dir)


def team_parents_path(data_dir=None) -> pathlib.Path:
    return _data_path(TEAM_PARENTS_FILE, data_dir)


def possible_sources_path(data_dir=None) -> pathlib.Path:
    return _data_path(POSSIBLE_SOURCES_FILE, data_dir)


def patterns_path(data_dir=None) -> pathlib.Path:
    return _data_path(PATTERNS_FILE, data_dir)


def thresholds_path(data_dir=None) -> pathlib.Path:
    return _data_path(THRESHOLDS_FILE, data_dir)


def explanation_settings_path() -> pathlib.Path:
    return data_dir() / "config" / "aciklama.toml"


def _reject_unknown_keys(values: dict, allowed: set[str], prefix: str = "") -> None:
    """A misspelt key ("tua") would otherwise be ignored and the method would quietly run with another setting."""
    unknown = values.keys() - allowed
    if unknown:
        raise ValueError(f"Unknown settings: {', '.join(prefix + key for key in sorted(unknown))}")


def _load_semantic(values) -> SemanticSettings:
    if not isinstance(values, dict):
        raise ValueError("semantic must be a table")
    _reject_unknown_keys(values, {"enabled", "top_k", "model", "revision", "tau", "delta"}, "semantic.")

    enabled = values.get("enabled")
    top_k = values.get("top_k")
    if not isinstance(enabled, bool):
        raise ValueError("semantic.enabled must be a boolean")
    if type(top_k) is not int or top_k < 2:
        raise ValueError("semantic.top_k must be an integer of at least 2")

    if enabled:
        for key in ("model", "revision", "tau", "delta"):
            if key not in values:
                raise ValueError(f"semantic.{key} is required when semantic.enabled is true")

    for key in ("model", "revision"):
        if key in values and (not isinstance(values[key], str) or not values[key].strip()):
            raise ValueError(f"semantic.{key} must be a non-blank string")

    tau = values.get("tau")
    delta = values.get("delta")
    if tau is not None and (type(tau) not in (int, float) or not 0 < tau <= 1):
        raise ValueError("semantic.tau must be a number in (0, 1]")
    if delta is not None and (type(delta) not in (int, float) or not 0 <= delta < 1):
        raise ValueError("semantic.delta must be a number in [0, 1)")

    return SemanticSettings(
        enabled=enabled,
        top_k=top_k,
        model=values.get("model"),
        revision=values.get("revision"),
        tau=float(tau) if tau is not None else None,
        delta=float(delta) if delta is not None else None,
    )


def load_thresholds(path: str | pathlib.Path) -> Thresholds:
    """Read and validate the matching settings from a TOML file."""
    with open(path, "rb") as f:
        values = tomllib.load(f)
    _reject_unknown_keys(values, {"fuzzy_cutoff", "semantic", "fixed_on", "dev_split_sha256"})
    fuzzy_cutoff = values.get("fuzzy_cutoff")
    if type(fuzzy_cutoff) not in (int, float) or not 0 < fuzzy_cutoff <= 1:
        raise ValueError("fuzzy_cutoff must be a number in (0, 1]")
    return Thresholds(fuzzy_cutoff=float(fuzzy_cutoff), semantic=_load_semantic(values.get("semantic")))


def thresholds(data_dir=None) -> Thresholds:
    return load_thresholds(thresholds_path(data_dir))


def rules_file_name() -> str:
    return os.environ.get("NUTRISCAN_RULES_FILE") or _DEFAULT_RULES_FILE


def rules_path() -> pathlib.Path:
    """Rule table file; NUTRISCAN_RULES_FILE overrides the file name inside data/kurallar/."""
    return data_dir() / "kurallar" / rules_file_name()


def conditions_path() -> pathlib.Path:
    return data_dir() / "kurallar" / "durumlar.csv"


def sources_path() -> pathlib.Path:
    return data_dir() / "kaynaklar.csv"
