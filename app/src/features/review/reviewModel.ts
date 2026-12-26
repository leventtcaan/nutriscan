import type { AnalysisRequest, ConditionInfo } from '../../api/types';
import { t } from '../../i18n';
import type { Draft, NutritionField } from '../../state/session';

export const MAX_INGREDIENTS_LENGTH = 8000;

export const NUTRITION_FIELDS: readonly { key: NutritionField; max: number | null }[] = [
  { key: 'energy_kcal', max: null },
  { key: 'fat_g', max: 100 },
  { key: 'saturated_fat_g', max: 100 },
  { key: 'carbohydrate_g', max: 100 },
  { key: 'sugars_g', max: 100 },
  { key: 'protein_g', max: 100 },
  { key: 'salt_g', max: 100 },
  { key: 'sodium_g', max: 40 },
];

export function nutritionInputField(requirement: string): string {
  return requirement === 'sodium_g' ? 'salt_g' : requirement;
}

export function nutrientLabel(id: string, short = false): string {
  const field = NUTRITION_FIELDS.find(({ key }) => key === id);
  if (!field) return t('nutrition.unknown');
  return t(short ? `nutrition.short.${field.key}` : `nutrition.${field.key}`);
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1);
}

export function addNutrientLabel(field: string): string | null {
  if (!NUTRITION_FIELDS.some(({ key }) => key === field)) return null;

  return t('results.addNutrition', { field: capitalize(nutrientLabel(field, true)) });
}

export function requiredNutritionFields(catalog: readonly ConditionInfo[], selected: readonly string[]): Set<string> {
  return new Set(catalog.filter((condition) => selected.includes(condition.condition_id))
    .flatMap((condition) => condition.required_nutrition ?? [])
    .map(nutritionInputField));
}

export function countIngredientsCharacters(text: string): number {
  return Array.from(text).length;
}

export function parseAmount(raw: string): { ok: true; value: number | null } | { ok: false } {
  const text = raw.trim();
  if (text === '') {
    return { ok: true, value: null };
  }
  if (!/^-?\d+(?:[.,]\d+)?$/.test(text)) {
    return { ok: false };
  }
  const value = Number(text.replace(',', '.'));
  return Number.isFinite(value) ? { ok: true, value } : { ok: false };
}

/** A plain number the label can carry for this nutrient (0 to its maximum). */
export function nutrientInRange(field: string, raw: string): boolean {
  const amount = parseAmount(raw);
  const max = NUTRITION_FIELDS.find(({ key }) => key === field)?.max;
  return amount.ok && amount.value !== null && amount.value >= 0 && (max == null || amount.value <= max);
}

export type FieldError = 'invalid' | 'negative' | 'tooLarge';

export interface DraftValidation {
  ingredients: 'empty' | 'tooLong' | null;
  fields: Partial<Record<NutritionField, FieldError>>;
  valid: boolean;
}

function inspectDraft(draft: Draft) {
  const { ingredientsText, basis } = draft;
  let ingredients: DraftValidation['ingredients'] = null;
  if (countIngredientsCharacters(ingredientsText) > MAX_INGREDIENTS_LENGTH) {
    ingredients = 'tooLong';
  } else if (ingredientsText.trim() === '') {
    ingredients = 'empty';
  }

  const fields: DraftValidation['fields'] = {};
  const values: Partial<Record<NutritionField, number>> = {};
  for (const { key, max } of NUTRITION_FIELDS) {
    const amount = parseAmount(draft.nutrition[key] ?? '');
    if (!amount.ok) {
      fields[key] = 'invalid';
    } else if (amount.value !== null) {
      if (amount.value < 0) {
        fields[key] = 'negative';
      } else if (max !== null && amount.value > max) {
        fields[key] = 'tooLarge';
      } else {
        values[key] = amount.value;
      }
    }
  }

  const validation: DraftValidation = { ingredients, fields, valid: ingredients === null && Object.keys(fields).length === 0 };
  const nutrition = Object.keys(values).length > 0 ? { basis, ...values } : undefined;
  return { validation, nutrition };
}

export function validateDraft(draft: Draft): DraftValidation {
  return inspectDraft(draft).validation;
}

export function buildAnalysisRequest(draft: Draft, conditions: readonly string[]): AnalysisRequest {
  const { validation, nutrition } = inspectDraft(draft);
  if (!validation.valid || conditions.length === 0) {
    throw new Error('Analysis requires valid ingredients, nutrition values and a condition selection.');
  }
  const body: AnalysisRequest = { ingredients_text: draft.ingredientsText, conditions: [...conditions] };
  if (nutrition) {
    body.nutrition = nutrition;
  }
  return body;
}
