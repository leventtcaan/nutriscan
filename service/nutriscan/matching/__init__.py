"""Dictionary matching (C4) and optional semantic candidate search (C5)."""
from .lexical import UNRECOGNISED_METHODS, Dictionary, Match
from . import semantic

__all__ = ["Dictionary", "Match", "UNRECOGNISED_METHODS", "semantic"]
