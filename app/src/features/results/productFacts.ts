import type { AnalysisResponse } from '../../api/types';
import { t } from '../../i18n';
import { UNREAD } from './wordStore';

export interface Fact {
  key: string;
  value: string;
  label: string;
}

/** Additives and ingredients as the label gives them. A count that may be too low says so with a "+". */
export function productFacts({ mentions }: Pick<AnalysisResponse, 'mentions'>): Fact[] {
  const facts: Fact[] = [];
  const parts = mentions.filter(({ kind, match }) => kind === 'ingredient' && match.method !== 'noise');
  const unread = parts.some(({ match }) => UNREAD.has(match.method));
  const additives = new Set(parts.flatMap(({ match }) => (/^E\d{3}/u.test(match.concept_id ?? '') ? [match.concept_id] : [])));
  const whole = parts.filter(({ parent_id }) => !parent_id);
  // "0 katkı" beside a word nobody could read would be a claim about that word.
  if (parts.length > 0 && !(unread && additives.size === 0)) {
    facts.push({ key: 'additives', value: `${additives.size}${unread ? '+' : ''}`, label: t('facts.additives') });
  }
  // Words nobody could read may be no ingredients at all, so with them any count would be made up.
  if (whole.length > 1 && !unread) facts.push({ key: 'ingredients', value: String(whole.length), label: t('facts.ingredients') });
  return facts;
}
