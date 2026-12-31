import type { AnalysisResponse, Outcome } from '../../api/types';
import { hasTranslation, t } from '../../i18n';
import type { Person } from '../../state/profileStorage';
import { resultWords } from '../results/marks';
import { openAnswer } from '../results/openAnswer';
import { isRepaired } from '../results/outcomeExplanation';
import { OUTCOME_SEVERITY, shortConditionName } from '../results/resultsModel';
import { nutrientLabel } from '../review/reviewModel';

const words = (conditions: readonly string[], kind: 'food' | 'amount') => conditions.flatMap((id) => {
  const key = `host.${kind}.${id}`;
  return hasTranslation(key) ? [t(key)] : [];
});

const listed = (items: readonly string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ve ${items.at(-1)}`);

/** For a host without the app: what to look for, and to send a photo. Written for the user to change before it goes. */
export function hostMessage({ name, conditions }: Pick<Person, 'name' | 'conditions'>): string {
  const who = name ? `${name} ` : '';
  const [foods, amounts] = [words(conditions, 'food'), words(conditions, 'amount')];
  // A condition this version has no words for must not be missing from the message.
  const others = conditions.filter((id) => !hasTranslation(`host.food.${id}`) && !hasTranslation(`host.amount.${id}`)).map((id) => shortConditionName(id, id));
  return [
    foods.length > 0 && t(name ? 'host.cannotOther' : 'host.cannotSelf', { who, foods: foods.join('; ') }),
    amounts.length > 0 && t(name ? 'host.carefulOther' : 'host.carefulSelf', { who, foods: listed(amounts) }),
    others.length > 0 && t(name ? 'host.carefulOther' : 'host.carefulSelf', { who, foods: listed(others) }),
    t('host.photo'),
    t('host.noAnswer'),
  ].filter(Boolean).join(' ');
}

interface Reply {
  /** Only the results of the person it is about. */
  analysis: Pick<AnalysisResponse, 'results' | 'mentions'>;
  /** Part of the label could not be read. */
  unread: boolean;
  /** Names from "Alıyoruz" where nothing was found for this person. */
  instead: readonly string[];
  notice: string | null;
}

/**
 * The whole list was read and names none of what is still open. What was read, why that does not settle it, and which
 * words on the pack would. Null while anything is open for another reason.
 */
function notListed({ results, mentions }: Reply['analysis']): string | null {
  const open = results.filter(({ outcome }) => outcome === 'UNVERIFIED')
    .map((result) => ({ result, answer: openAnswer(result, mentions, (field) => nutrientLabel(field, true)) }));
  if (open.length === 0 || open.some(({ answer }) => answer?.kind !== 'absent')) return null;
  const foods = [...new Set(open.flatMap(({ answer }) => answer?.food?.toLocaleLowerCase('tr-TR') || []))];
  const claimOf = ({ open_questions = [] }: typeof results[number]) => open_questions.find(({ kind, text }) => kind === 'claim' && text)?.text;
  const claims = [...new Set(open.flatMap(({ result }) => claimOf(result) ?? []))];
  const limits = open.flatMap(({ result, answer }) => (claimOf(result) ? [] : answer?.line ?? []));
  return [
    t('reply.absent', { foods: listed(foods) }), ...new Set(limits), ...claims.map((claim) => t('reply.claim', { claim })),
  ].join(' ');
}

/** The answer to "bu olur mu?". The outcome decides the sentence; nothing here is friendlier than the result was. */
export function replyText({ analysis: { results, mentions }, unread, instead, notice }: Reply): string {
  const worst = [...results].sort((a, b) => OUTCOME_SEVERITY[a.outcome] - OUTCOME_SEVERITY[b.outcome])[0]?.outcome ?? 'UNVERIFIED';
  // Only words that were read as they are printed may be quoted; without one the sentence stays general.
  const sure = mentions.filter((mention) => !isRepaired(mention));
  const found = (outcome: Outcome) => [...new Set(results.filter((result) => result.outcome === outcome)
    .flatMap((result) => resultWords(result, sure).map(({ name, mayContain }) => (mayContain ? t('results.mayContain', { word: name }) : name))))].slice(0, 3);
  const other = instead.length > 0 ? t('reply.instead', { names: instead.slice(0, 2).join(' ya da ') }) : null;
  const parts: Record<Outcome, (string | null)[]> = {
    NOT_SUITABLE: [found('NOT_SUITABLE').length > 0 ? t('reply.no', { words: listed(found('NOT_SUITABLE')) }) : t('reply.noPlain'), other],
    CAUTION: [found('CAUTION').length > 0 ? t('reply.careful', { words: listed(found('CAUTION')) }) : t('reply.carefulPlain'), other],
    UNVERIFIED: unread ? [t('reply.unread')] : [notListed({ results, mentions }) ?? t('reply.unsure'), other],
    NO_ISSUE_FOUND: [t('reply.yes'), t('reply.kitchen')],
  };
  return [...parts[worst], notice && `(${notice})`].filter(Boolean).join(' ');
}
