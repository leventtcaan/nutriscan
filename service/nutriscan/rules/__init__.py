"""Rule table → outcome per condition (C6). The decision comes only from the rule table (K5)."""
from .engine import UNKNOWN_REASON, active_rules, evaluate, load_rules

__all__ = ["UNKNOWN_REASON", "active_rules", "evaluate", "load_rules"]
