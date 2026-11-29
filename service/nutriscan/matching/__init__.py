"""Dictionary matching (C4) and optional semantic candidate search (C5)."""
from .lexical import SEMANTIC_METHOD, UNRECOGNISED_METHODS, Dictionary, Match
from . import semantic

__all__ = ["Dictionary", "Match", "SEMANTIC_METHOD", "UNRECOGNISED_METHODS", "semantic"]
