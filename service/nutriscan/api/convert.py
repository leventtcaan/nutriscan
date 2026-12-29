"""Convert the analysis pipeline's inputs and outputs to and from API fields."""
import base64
from itertools import chain

from .. import codes, rules
from ..explain.lists import WEB_SOURCE
from ..products.find import READ_SOURCE, RECORDED, Found, from_reading, name_foods

_API_NUTRIENTS = ("sugars_g", "salt_g", "sodium_g", "carbohydrate_g")   # request fields the rule table can read


def pipeline_nutrition(nutrition):
    """API nutrition → rule-table fields (translation in codes.py, 04-veri-modeli §3.1) and the liquid flag."""
    values = {codes.nutrient_from_api(field): getattr(nutrition, field, None) for field in _API_NUTRIENTS}
    return values, nutrition is not None and nutrition.basis == "per_100ml"


def nutrition_field_names(targets):
    return list(dict.fromkeys(codes.nutrient_to_api(target) for target in targets if target))


def mentions_to_api(analysis, dictionary):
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
                "concept_name_tr": dictionary.name_tr(concept_id) if concept_id else None,
                "method": match.method,
                "score": match.score if concept_id else None,
                "matched_alias": match.alias or None,
            },
        })
        if concept_id in dictionary.possible_sources:
            mentions[-1]["match"]["possible_sources"] = dictionary.possible_sources[concept_id]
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


def _question_to_api(question, mention_ids_by_position):
    question = {**question, "outcome": codes.outcome_to_api(question["outcome"])}
    if "positions" in question:
        question["mention_ids"] = [mention_ids_by_position[position] for position in question.pop("positions")]
    return question


def condition_result_to_api(condition, result, rows_by_id, unknown_mentions, mention_ids_by_position, questions=()):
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
        "open_questions": [_question_to_api(question, mention_ids_by_position) for question in questions],
        "coverage": {"active_rules": condition["active_rules"], "note_tr": condition["coverage_note_tr"]},
    }


_LABEL_WARNING = "Alırken etikete yine bak."
_ALTERNATIVES_NOTICE = ("Bunlar sonuç değil, bakılacak adaylar: kayıtlı eski bir etikette bulgu çıkmadı. Tarif değişmiş ya da kayıt "
                        "eksik olabilir; \"içerebilir\" uyarıları kayıtta bulunmayabilir. " + _LABEL_WARNING)
_ATTRIBUTION = {
    "text_tr": "Ürün verisi: Open Food Facts katkıcıları, Open Database License (ODbL)",
    "url": "https://world.openfoodfacts.org",
    "license": "ODbL 1.0",
    "license_url": "https://opendatacommons.org/licenses/odbl/1-0/",
}


def _why_tr(candidate, condition_names):
    """Why it is on the list: what was checked, never that it fits."""
    names = ", ".join(condition_names[condition] for condition in candidate.results)
    return [f"Kayıtlı içindekiler listesinin tamamı okundu ({candidate.phrase_count} ifade).",
            f"Kayıtta şu durumlar için olumsuz kural çalışmadı: {names}.",
            f"Paket kaynakta en son {candidate.seen_on:%d.%m.%Y} tarihinde görüldü."]


def _recorded_nutrition(product):
    values = {field: float(value) for field in RECORDED if (value := getattr(product, field)) is not None}
    return {"basis": "per_100ml" if product.package_unit == "ml" else "per_100g", **values} if values else None


def product_to_api(p, dictionary):
    return {
        "barcode": p.barcode,
        "name": p.name,
        "brand": p.brand,
        "ingredients_text": p.ingredients_text,
        "shown_text": p.shown_text,
        # A list a machine read or found can miss a line, so the foods in the name still count beside it.
        "name_foods": name_foods(p.name, dictionary) if p.from_photo or p.source == WEB_SOURCE or not p.ingredients_text else None,
        "from_photo": p.from_photo,
        "pack_statements": list(p.statements),
        "nutrition": _recorded_nutrition(p),
        "photo": f"data:image/jpeg;base64,{base64.b64encode(p.front_jpeg).decode()}" if p.front_jpeg else None,
        "label": {"seen_on": p.seen_on.isoformat(), "source": p.source,
                  "url": p.url if p.url or p.source == READ_SOURCE else f"{_ATTRIBUTION['url']}/product/{p.barcode}"},
    }


def read_pack_to_api(pack, barcode, today, dictionary):
    """A pack read just now, in the shape of a known product."""
    row = {**dict.fromkeys(RECORDED), **pack.nutrition, "barcode": barcode, "name": pack.name,
           "brand": pack.brand, "read_on": today, "ingredients_text": pack.ingredients_text, "statements": pack.statements, "basis": pack.basis}
    return product_to_api(from_reading(row), dictionary)


def found_list_to_api(found, name, brand, today, dictionary):
    """A list found on the web just now, in the shape of a known product."""
    return product_to_api(Found(**dict.fromkeys((*RECORDED, "front_jpeg", "package_unit")), barcode=None, name=name, brand=brand,
                                source=found.source, seen_on=today, ingredients_text=found.ingredients_text, from_photo=False,
                                statements=list(found.statements), url=found.url), dictionary)


def products_to_api(found, dictionary):
    return {
        "products": [product_to_api(p, dictionary) for p in found],
        "notice_tr": _LABEL_WARNING,
        "attribution": _ATTRIBUTION,
    }


def catalogue_to_api(listed):
    return {**listed, "attribution": _ATTRIBUTION}


def alternatives_to_api(found, condition_names):
    return {
        "candidates": [{
            "barcode": c.barcode,
            "name": c.name,
            "brand": c.brand,
            "label": {"seen_on": c.seen_on.isoformat(), "source": c.source,
                      "url": f"{_ATTRIBUTION['url']}/product/{c.barcode}"},
            "results": [{"condition_id": condition, "outcome": codes.outcome_to_api(label), "outcome_label_tr": label}
                        for condition, label in c.results.items()],
            "why_tr": _why_tr(c, condition_names),
            "warning_tr": _LABEL_WARNING,
        } for c in found.candidates],
        "checked": {"products": found.products, "readable_labels": found.readable},
        "notice_tr": _ALTERNATIVES_NOTICE,
        "attribution": _ATTRIBUTION,
    }
