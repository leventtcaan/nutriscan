"""Version identifiers for the data and active rules loaded at startup."""
import hashlib
import json
import os
import subprocess
from importlib import metadata
from pathlib import Path

from .. import config
from ..explain.llm import PROMPT_VERSION


def _git_revision():
    if revision := os.environ.get("NUTRISCAN_GIT_REVISION", "").strip():
        return revision                                         # set in the docker image (no .git inside)
    try:
        result = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=Path(__file__).resolve().parents[3],
            capture_output=True, check=True, text=True,
        )
    except (OSError, subprocess.CalledProcessError):
        return "nogit"
    return result.stdout.strip() or "nogit"


def _data_hash(root):
    paths = sorted(path.relative_to(root).as_posix() for path in root.rglob("*") if path.is_file())
    digest = hashlib.sha256()
    for relative_path in paths:
        content = (root / relative_path).read_bytes()
        digest.update(f"{relative_path}\0{len(content)}\0".encode("utf-8"))
        digest.update(content)
    return digest.hexdigest()[:12]


def build_versions(active_rows, llm_provider=None, drafts=False):
    rule_json = json.dumps(sorted(active_rows, key=lambda row: row["kural_id"]), sort_keys=True)
    return {
        "service": metadata.version("nutriscan"),
        "kb": f"{_git_revision()}-{_data_hash(config.data_dir())}{'+taslak' if drafts else ''}",   # drafts change the answer
        "rules": hashlib.sha256(rule_json.encode("utf-8")).hexdigest()[:12],
        "thresholds": hashlib.sha256(config.thresholds_path().read_bytes()).hexdigest()[:12],
        "explanation_prompt": PROMPT_VERSION if llm_provider is not None else None,
        "embedding_model": None,
        "llm_model": llm_provider.name if llm_provider is not None else None,
    }
