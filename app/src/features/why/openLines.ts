import type { AnalysisResponse, ConditionResult } from '../../api/types';
import { hasTranslation, t } from '../../i18n';
import { displayText } from '../../i18n/displayText';

type Mentions = AnalysisResponse['mentions'];

const MAX_WORDS = 3;
const MAX_LENGTH = 40;

const listed = (items: readonly string[]) => (
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ve ${items.at(-1)}`
);

/** What the open words could turn out to be; null where the question is how much and not whether. */
const food = ({ condition_id }: ConditionResult): string | null => {
  const key = `ask.food.${condition_id}`;
  return hasTranslation(key) ? t(key) : null;
};

function unreadWords({ open_questions = [] }: ConditionResult, mentions: Mentions): string[] {
  const ids = new Set(open_questions.flatMap(({ kind, mention_ids = [] }) => (kind === 'unread' ? mention_ids : [])));
  return [...new Set(mentions.flatMap(({ id, raw }) => {
    const word = ids.has(id) ? displayText(raw.replace(/\s+/g, ' ').trim()) : null;
    // "min. %28" is not a word anybody could look up.
    return word && /\p{L}{3}/u.test(word.replace(/(?<!\p{L})(?:min|max|maks|en az|en çok)(?!\p{L})/giu, '')) && word.length <= MAX_LENGTH ? [word] : [];
  }))].slice(0, MAX_WORDS);
}

/** What would settle this result, as the engine worked it out. Never says what the answer will be. `explained`: no word is left to ask about. */
export function openLines(result: ConditionResult, mentions: Mentions, explained = false): string[] {
  const source = food(result);
  if (result.outcome !== 'UNVERIFIED' || result.coverage.active_rules === 0 || !source) return [];
  const words = unreadWords(result, mentions).map((word) => `“${word}”`);
  return (result.open_questions ?? []).flatMap(({ kind, outcome, text, also_unread }) => {
    if (kind === 'unread') {
      if (explained) return [];
      return words.length > 0
        ? [t(words.length > 1 ? 'ask.unreadMany' : 'ask.unread', { words: listed(words), food: source, outcome: t(`outcome.${outcome}`) })] : [];
    }
    return text ? [t(also_unread && !explained ? 'ask.claimToo' : 'ask.claim', { claim: text })] : [];
  });
}
