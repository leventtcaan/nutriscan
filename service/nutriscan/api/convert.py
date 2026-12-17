"""Convert the analysis pipeline's inputs and outputs to and from API fields."""
from itertools import chain

from .. import codes, evidence as evidence_data, rules

_API_NUTRIENTS = ("sugars_g", "salt_g", "sodium_g", "carbohydrate_g")   # request fields the rule table can read


def pipeline_nutrition(nutrition):
    """API nutrition → rule-table fields (translation in codes.py, 04-veri-modeli §3.1) and the liquid flag."""
    values = {codes.nutrient_from_api(field): getattr(nutrition, field, None) for field in _API_NUTRIENTS}
    return values, nutrition is not None and nutrition.basis == "per_100ml"


def nutrition_field_names(targets):
    return list(dict.fromkeys(codes.nutrient_to_api(target) for target in targets if target))


def mentions_to_api(analysis, dictionary, evidence_by_concept=None, conditions=()):
    evidence_by_concept = evidence_by_concept or {}
    selected_conditions = set(conditions)
    children = {}
    root_number = 0
    mentions = []
    mention_ids_by_position = {}
    for position, (mention, match) in enumerate(chain(analysis.matched, analysis.may_matched)):
        if id(mention) in children:
            mention_id, parent_id = children.pop(id(mention))
        else:
            root_number += 1
            mention_id, parent_id = f"m{root_number}", None
        for index, child in enumerate(mention.children, 1):
            children[id(child)] = (f"{mention_id}.{index}", mention_id)
        mention_ids_by_position[position] = mention_id

        concept_id = match.concept_id or None
        mentions.append({
            "id": mention_id,
            "raw": mention.raw,
            "normalized": mention.norm,
            "kind": mention.kind,
            "parent_id": parent_id,
            "match": {
                "concept_id": concept_id,
                "concept_name_tr": dictionary.name(concept_id) if concept_id else None,
                "method": match.method,
                "score": match.score if concept_id else None,
                "matched_alias": match.alias or None,
            },
            "evidence": evidence_data.for_conditions(
                evidence_by_concept.get(concept_id, ()), selected_conditions
            ) if concept_id else [],
        })
        if getattr(match, "candidates", None):
            mentions[-1]["match"]["candidates"] = [{"concept_id": candidate, "alias": match.alias}
                                                   for candidate in match.candidates[:5]]   # openapi maxItems
    return mentions, mention_ids_by_position


def _reason_to_api(reason, row, mention_ids_by_position):
    source = {"document": reason["kaynak"]}
    result = {
        "rule_id": reason["kural_id"],
        "rule_type": "uncertainty" if row is None else codes.rule_type_to_api(row["kural_turu"]),
        "outcome": codes.outcome_to_api(reason["sonuc"]),
        "detail": reason["neden"],
        "mention_ids": [mention_ids_by_position[position] for position in reason["ifadeler"]],
        "source": source,
    }
    if row is None:
        source["source_type"] = "team_decision"
    else:
        if section := row.get("kaynak_bolum"):
            source["section"] = section
        if source_kind := row.get("kaynak_turu"):
            source["source_type"] = codes.source_kind_to_api(source_kind)
        if url := row.get("kaynak_url"):
            source["url"] = url
        if version := row.get("surum"):
            result["rule_version"] = str(version)
    return result


def condition_result_to_api(condition, result, rows_by_id, unknown_mentions, mention_ids_by_position):
    reasons = []
    missing_targets = []
    unknown_affected_outcome = False
    for reason in result["kurallar"]:
        rule_id = reason["kural_id"]
        row = None if rule_id == "-" else rows_by_id[rule_id]
        reasons.append(_reason_to_api(reason, row, mention_ids_by_position))
        if row is None and reason["neden"].startswith((rules.UNKNOWN_REASON, rules.NOTHING_RECOGNISED_REASON)):
            unknown_affected_outcome = True
        if row is not None and row["kural_turu"] == "eksik_veri":
            missing_targets.append(row["hedef"])
    return {
        "condition_id": condition["condition_id"],
        "outcome": codes.outcome_to_api(result["sonuc"]),
        "outcome_label_tr": result["sonuc"],
        "reasons": reasons,
        "missing_inputs": nutrition_field_names(missing_targets),
        "unknown_mentions": unknown_mentions if unknown_affected_outcome else [],
        "coverage": {"active_rules": condition["active_rules"], "note_tr": condition["coverage_note_tr"]},
    }
