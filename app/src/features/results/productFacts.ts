import type { AnalysisResponse } from '../../api/types';
import { t } from '../../i18n';
import type { Draft } from '../../state/session';

export interface Fact {
  key: string;
  value: string;
  label: string;
  note: string | null;
  /** How much of the product it is, in percent; null when that says nothing. */
  share: number | null;
}

const UNREAD: readonly string[] = ['unknown', 'ambiguous', 'abstain'];

/** Sugar, salt, additives and ingredients as the label gives them. A count that may be too low says so with a "+". */
export function productFacts({ nutrition, basis }: Draft, { mentions }: Pick<AnalysisResponse, 'mentions'>): Fact[] {
  const facts: Fact[] = [];
  for (const [field, label] of [['sugars_g', t('facts.sugar')], ['salt_g', t('facts.salt')]] as const) {
    const amount = nutrition[field]?.trim();
    const grams = Number(amount?.replace(',', '.'));
    if (!amount || !Number.isFinite(grams)) continue;
    facts.push({ key: field, value: `${amount.replace('.', ',')} g`, label, note: t(basis === 'per_100ml' ? 'facts.per100ml' : 'facts.per100g'), share: Math.min(100, Math.max(0, grams)) });
  }
  const parts = mentions.filter(({ kind, match }) => kind === 'ingredient' && match.method !== 'noise');
  const unread = parts.some(({ match }) => UNREAD.includes(match.method));
  const additives = new Set(parts.flatMap(({ match }) => (/^E\d{3}/u.test(match.concept_id ?? '') ? [match.concept_id] : [])));
  const whole = parts.filter(({ parent_id }) => !parent_id);
  // "0 katkı" beside a word nobody could read would be a claim about that word.
  if (parts.length > 0 && !(unread && additives.size === 0)) {
    facts.push({ key: 'additives', value: `${additives.size}${unread ? '+' : ''}`, label: t('facts.additives'), note: null, share: null });
  }
  // Words nobody could read may be no ingredients at all, so with them any count would be made up.
  if (whole.length > 1 && !unread) facts.push({ key: 'ingredients', value: String(whole.length), label: t('facts.ingredients'), note: null, share: null });
  return facts;
}
