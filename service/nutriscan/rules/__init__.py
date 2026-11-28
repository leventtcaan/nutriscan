"""Rule table → outcome per condition (C6). The decision comes only from the rule table (K5)."""
from .engine import NOTHING_RECOGNISED_REASON, UNKNOWN_REASON, active_rules, evaluate, load_rules

__all__ = ["NOTHING_RECOGNISED_REASON", "UNKNOWN_REASON", "active_rules", "evaluate", "load_rules"]
