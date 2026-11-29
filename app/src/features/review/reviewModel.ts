import type { AnalysisRequest } from '../../api/types';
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
