import type { AnalysisResponse, ConditionResult } from '../../api/types';
import { hasTranslation, t } from '../../i18n';
import { displayText } from '../../i18n/displayText';

type Mentions = AnalysisResponse['mentions'];
type Results = readonly ConditionResult[];

const MAX_WORDS = 3;
const MAX_LENGTH = 40;

const listed = (items: readonly string[], last: string) => (
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${last} ${items.at(-1)}`
);

/** What to ask about; null where a producer could not settle it, because the question is how much and not whether. */
const food = ({ condition_id }: ConditionResult): string | null => {
  const key = `ask.food.${condition_id}`;
  return hasTranslation(key) ? t(key) : null;
};

/** A result somebody who knows the recipe could settle. */
export const canAsk = (result: ConditionResult) => (
  result.outcome === 'UNVERIFIED' && result.coverage.active_rules > 0 && food(result) !== null
);

function unreadWords(results: Results, mentions: Mentions): string[] {
  const ids = new Set(results.flatMap(({ open_questions = [] }) => open_questions.flatMap(({ kind, mention_ids = [] }) => (kind === 'unread' ? mention_ids : []))));
  return [...new Set(mentions.flatMap(({ id, raw }) => {
    const word = ids.has(id) ? displayText(raw.replace(/\s+/g, ' ').trim()) : null;
    // "min. %28" is not a word anybody can answer for.
    return word && /\p{L}{3}/u.test(word.replace(/(?<!\p{L})(?:min|max|maks|en az|en çok)(?!\p{L})/giu, '')) && word.length <= MAX_LENGTH ? [word] : [];
  }))].slice(0, MAX_WORDS);
}

/** What would settle this result, as the engine worked it out. Never says what the answer will be. */
export function openLines(result: ConditionResult, mentions: Mentions): string[] {
  const source = food(result);
  if (!canAsk(result) || !source) return [];
  const words = unreadWords([result], mentions).map((word) => `“${word}”`);
  return (result.open_questions ?? []).flatMap(({ kind, outcome, text, also_unread }) => {
    if (kind === 'unread') {
      return words.length > 0
        ? [t(words.length > 1 ? 'ask.unreadMany' : 'ask.unread', { words: listed(words, 've'), food: source, outcome: t(`outcome.${outcome}`) })] : [];
    }
    return text ? [t(also_unread ? 'ask.claimToo' : 'ask.claim', { claim: text })] : [];
  });
}

/** A message for the producer. It names foods, not the person or their condition. */
export function producerMessage(results: Results, mentions: Mentions, product: string | null): string {
  const asked = results.filter(canAsk);
  const words = unreadWords(asked, mentions).map((word) => `“${word}”`);
  const foods = [...new Set(asked.flatMap((result) => food(result) ?? []))];
  const questions = [
    t('ask.contains', { foods: listed(foods, 'ya da') }),
    words.length > 0 && t(words.length > 1 ? 'ask.sourceMany' : 'ask.source', { words: listed(words, 've') }),
    t('ask.traces'),
  ].filter(Boolean).map((question, index) => `${index + 1}. ${question}`);
  return [t('ask.hello', { product: product ?? t('ask.product') }), ...questions, t('ask.batch')].join('\n');
}
