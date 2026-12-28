import type { Outcome } from '../../api/types';
import type { Draft, NutritionField } from '../../state/session';
import { parseAmount } from '../review/reviewModel';

export type Level = 'low' | 'medium' | 'high';
export type RingField = Extract<NutritionField, 'fat_g' | 'saturated_fat_g' | 'sugars_g' | 'salt_g'>;

export interface RingValue {
  field: RingField;
  /** As it is shown; null when the label gave none. */
  amount: string | null;
  level: Level | null;
}

type Limits = Record<RingField, readonly [low: number, high: number]>;

/**
 * UK front-of-pack labelling guidance, tables 2 and 3: at most the first number is low, more than the second is high.
 * The guidance has no total; counting the low ones is our own summary, and it never touches a result.
 */
export const LIMITS: Record<Draft['basis'], Limits> = {
  per_100g: { fat_g: [3, 17.5], saturated_fat_g: [1.5, 5], sugars_g: [5, 22.5], salt_g: [0.3, 1.5] },
  per_100ml: { fat_g: [1.5, 8.75], saturated_fat_g: [0.75, 2.5], sugars_g: [2.5, 11.25], salt_g: [0.3, 0.75] },
};
export const RING_SOURCE = 'https://assets.publishing.service.gov.uk/media/5a80cd03ed915d74e33fc7c5/FoP_Nutrition_labelling_UK_guidance.pdf';
export const RING_FIELDS: readonly RingField[] = ['fat_g', 'saturated_fat_g', 'sugars_g', 'salt_g'];
/** Salt is sodium times 2.5 on every EU and Turkish label. */
const SALT_IN_SODIUM = 2.5;

/** "0,0975" is a converted number nobody printed. Two decimals are kept; what the label itself says stays as it is. */
export function shownAmount(raw: string): string {
  const amount = parseAmount(raw);
  const text = raw.trim().replace('.', ',');
  if (!amount.ok || amount.value === null || (text.split(',')[1] ?? '').length <= 2) return text;
  const short = Number(amount.value.toFixed(2));
  return short === 0 && amount.value !== 0 ? text : String(short).replace('.', ',');
}

export function levelOf(field: RingField, grams: number, basis: Draft['basis']): Level {
  const [low, high] = LIMITS[basis][field];
  return grams <= low ? 'low' : grams > high ? 'high' : 'medium';
}

/** The four values of the ring, in the order a label prints them. The raw number is compared, never the shown one. */
export function ringValues({ nutrition, basis }: Pick<Draft, 'nutrition' | 'basis'>): RingValue[] {
  return RING_FIELDS.map((field) => {
    let raw = nutrition[field];
    if (field === 'salt_g' && !raw?.trim() && nutrition.sodium_g) {
      const sodium = parseAmount(nutrition.sodium_g);
      raw = sodium.ok && sodium.value !== null ? String(Number((sodium.value * SALT_IN_SODIUM).toFixed(6))) : undefined;
    }
    const amount = parseAmount(raw ?? '');
    if (!raw || !amount.ok || amount.value === null || amount.value < 0) return { field, amount: null, level: null };
    const level = levelOf(field, amount.value, basis);
    const shown = shownAmount(raw);
    const read = parseAmount(shown);
    // 0,304 g is over the limit and must not read "0,3 g, orta" beside "en çok 0,3 g".
    const same = read.ok && read.value !== null && levelOf(field, read.value, basis) === level;
    return { field, amount: same ? shown : raw.trim().replace('.', ','), level };
  });
}

/** Never next to "Uygun değil", and not while somebody's answer is still open: a good-looking ring would argue with the warning. */
export function ringAllowed(outcomes: readonly (Outcome | null | undefined)[]): boolean {
  return outcomes.length > 0 && outcomes.every((outcome) => outcome && outcome !== 'NOT_SUITABLE');
}
