"""Mention → concept matching. lexical: dictionary steps (C4); semantic candidate search (C5) comes in #26."""
from .lexical import UNRECOGNISED_METHODS, Dictionary, Match

__all__ = ["Dictionary", "Match", "UNRECOGNISED_METHODS"]
