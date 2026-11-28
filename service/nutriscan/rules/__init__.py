"""Rule table → outcome per condition (C6). The decision comes only from the rule table (K5)."""
from .engine import (
    MAY_CONTAIN_FALLBACK_REASON, NOTHING_RECOGNISED_REASON, SCOPE_REASON, UNKNOWN_REASON,
    active_rules, evaluate, load_rules,
)

__all__ = ["MAY_CONTAIN_FALLBACK_REASON", "NOTHING_RECOGNISED_REASON", "SCOPE_REASON", "UNKNOWN_REASON",
           "active_rules", "evaluate", "load_rules"]
