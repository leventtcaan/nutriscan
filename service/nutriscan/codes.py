"""Turkish values in data files ↔ English codes in the API (docs/tasarim/04-veri-modeli.md §3.1).

The only place where this translation happens. An unknown value raises KeyError instead of being guessed.
"""
from .types import Outcome

_RULE_TYPES = {"varlik": "presence", "icerebilir": "may_contain", "beyan": "claim", "miktar": "amount",
               "eksik_veri": "missing_data", "varsayilan": "default"}
_SOURCE_KINDS = {"mevzuat": "regulation", "klinik_kilavuz": "clinical_guideline", "efsa_gorusu": "efsa_opinion",
                 "ekip_karari": "team_decision"}
_NUTRIENTS = {"sekerler_g_100": "sugars_g", "tuz_g_100": "salt_g", "sodyum_g_100": "sodium_g",
              "karbonhidrat_g_100": "carbohydrate_g"}
_NUTRIENTS_FROM_API = {v: k for k, v in _NUTRIENTS.items()}
_NUTRIENT_LABELS_TR = {"sekerler_g_100": "şekerler", "tuz_g_100": "tuz", "sodyum_g_100": "sodyum",
                       "karbonhidrat_g_100": "karbonhidrat"}


def outcome_to_api(label: str) -> str:
    return Outcome(label).name


def rule_type_to_api(value: str) -> str:
    return _RULE_TYPES[value]


def source_kind_to_api(value: str) -> str:
    return _SOURCE_KINDS[value]


def nutrient_to_api(field: str) -> str:
    return _NUTRIENTS[field]


def nutrient_from_api(field: str) -> str:
    return _NUTRIENTS_FROM_API[field]


def nutrient_label_tr(field: str) -> str:
    return _NUTRIENT_LABELS_TR[field]
