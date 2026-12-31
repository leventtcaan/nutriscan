import type { ApiClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import type { AnalysisResponse, ConditionInfo, ConditionResult, Outcome } from '../../api/types';
import { hasTranslation, t, type TrKey } from '../../i18n';
import { displayText } from '../../i18n/displayText';
import { nutrientLabel } from '../review/reviewModel';
import { resultWords } from './marks';
import {
  additionalMissingNutrition, allUnverifiedSameCause, type CardLine, cardLine, coverageText, lowAmount, OUTCOME_SEVERITY, type ShownResult, summaryStrip,
} from './outcomeExplanation';

import { type OpenAnswer, openAnswer, openOrder } from './openAnswer';

export { OUTCOME_SEVERITY } from './outcomeExplanation';

export interface ResultCard {
  conditionId: string;
  name: string;
  shortName: string;
  outcome: Outcome;
  label: string;
  /** Said large in place of the outcome, which then stands right below it. */
  headline: string | null;
  open: OpenAnswer | null;
  /** The label words that decided the result, when there are any: the shortest answer to "why". */
  words: string[];
  line: CardLine;
  missingNutrition: ReturnType<typeof additionalMissingNutrition>;
  /** Fixed scope sentence; only for NO_ISSUE_FOUND, which must never read as "no problem" (07 §4.2). */
  scopeNote: string | null;
  /** An amount rule compares with a legal claim limit; next to the number it must not read as a personal one. */
  limitNote: string | null;
  accessibilityLabel: string;
}

export type ResultsView = { status: 'loading' } | { status: 'empty' }
  | { status: 'error'; title: string; offline: boolean; message: string; action: 'retry' | 'review' | 'profile'; retryAfterSeconds?: number; focusField?: string }
  | {
    status: 'content';
    cards: ResultCard[];
    explanation: string | null;
    summary: ReturnType<typeof summaryStrip>;
    sharedCause: ReturnType<typeof allUnverifiedSameCause>;
    ingredients: string;
  };

export function sortResults(results: readonly ConditionResult[], selectedOrder: readonly string[]): ConditionResult[] {
  const rank = new Map(selectedOrder.map((id, index) => [id, index]));
  return [...results].sort((a, b) => (
    OUTCOME_SEVERITY[a.outcome] - OUTCOME_SEVERITY[b.outcome]
    || (rank.get(a.condition_id) ?? selectedOrder.length) - (rank.get(b.condition_id) ?? selectedOrder.length)
  ));
}

/** Everyday name for the tight places; the full name comes from the service. */
export function shortConditionName(conditionId: string, name: string): string {
  const key = `condition.short.${conditionId}`;
  return hasTranslation(key) ? t(key) : name;
}

/**
 * What every result says about itself. The service can declare a demo in `disclaimer`; that shows even when the app was
 * started without EXPO_PUBLIC_TEST_RULES, and the two never appear together. `pinned` stays visible while the rest scrolls.
 */
export function resultNotice(
  { testRules, recordedExample }: Pick<ApiClient, 'testRules' | 'recordedExample'>,
  response: Pick<AnalysisResponse, 'disclaimer'> | null,
): { pinned: string | null; disclaimer: string | null } {
  // Fixed text of the service, not generated: it names "teşhis" on purpose, so the forbidden-word filter does not apply.
  const served = typeof response?.disclaimer === 'string' ? response.disclaimer.trim() : '';
  const demo = /ekip onayında/iu.test(served);
  const pinned = [demo ? served : testRules && t('results.testRules'), recordedExample && t('results.recordedExample')]
    .filter(Boolean).join(' ');
  return { pinned: pinned || null, disclaimer: demo ? null : served || t('disclaimer') };
}

/** Everyday names in the given order; a condition this version has never heard of uses the service's own name. */
export function conditionNames(ids: readonly string[], catalog: readonly ConditionInfo[], remembered: Record<string, string> = {}): string[] {
  const names = new Map(catalog.map(({ condition_id, name_tr }) => [condition_id, name_tr]));
  return ids.map((id) => shortConditionName(id, resultConditionName(names.get(id) ?? remembered[id])));
}

/** One person's part of the answer. The explanation covers everyone, so it only stays when nobody was left out. */
export function answerFor(response: AnalysisResponse, conditions: readonly string[]): AnalysisResponse {
  const results = response.results.filter(({ condition_id }) => conditions.includes(condition_id));
  if (results.length === response.results.length) return response;
  const { explanation: _, ...rest } = response;
  return { ...rest, results };
}

export function limitNote({ outcome, reasons }: ConditionResult): string | null {
  return reasons.some((reason) => reason.rule_type === 'amount' && reason.outcome === outcome) ? t('results.limitNote') : null;
}

export function coverageNoteText(note: string): string {
  return coverageText(note) ?? t('coverage.hidden');
}

export function resultConditionName(name?: string): string {
  return displayText(name) ?? t('conditions.unknownName');
}

export function viewFromAnalysis(
  response: AnalysisResponse,
  catalog: readonly ConditionInfo[],
  selectedOrder: readonly string[],
  ingredients = '',
): ResultsView {
  const { results, explanation, mentions } = response;
  if (results.length === 0) {
    return { status: 'empty' };
  }

  const names = new Map(catalog.map(({ condition_id, name_tr }) => [condition_id, name_tr]));
  const nutrient = (id: string) => nutrientLabel(id, true);
  const cards = sortResults(results, selectedOrder).map((result): ResultCard => {
    const { condition_id: conditionId, outcome } = result;
    const name = resultConditionName(names.get(conditionId));
    const label = t(`outcome.${outcome}`);
    const low = lowAmount(result, mentions);
    const open = openAnswer(result, mentions, nutrient);
    const words = outcome === 'UNVERIFIED' ? [] : [...new Set(resultWords(result, mentions)
      .map(({ name: word, mayContain }) => (mayContain ? t('results.mayContain', { word }) : word)))];
    // Nobody has seen the list yet. The outcome stands, and what it rests on is said before it.
    const named = (result as ShownResult).partial === 'name' && words.length > 0;
    const headline = open?.headline ?? (named ? t('record.nameHas', { word: words[0] }) : null);
    const line = cardLine(result, mentions, nutrient);
    return {
      conditionId,
      name,
      shortName: shortConditionName(conditionId, name),
      outcome,
      label,
      headline,
      open,
      words: named ? [] : words,
      line: named ? { text: t('record.nameFound'), action: null } : low ? { text: t('results.lowNote'), action: null } : { text: open?.line ?? line.text, action: open?.kind === 'absent' || open?.kind === 'asking' ? null : line.action },
      missingNutrition: additionalMissingNutrition(result, nutrient),
      scopeNote: outcome === 'NO_ISSUE_FOUND' ? t('results.noIssueScope') : null,
      limitNote: low ? t(`results.lowLimit.${low.what}`, { per: low.per }) : limitNote(result),
      accessibilityLabel: [name, headline, label].filter(Boolean).join(', '),
    };
  });

  // What is found stays first; among the open ones the least settled comes before "listede yok".
  const rank = (card: ResultCard) => OUTCOME_SEVERITY[card.outcome] * 10 + (card.outcome === 'UNVERIFIED' ? openOrder(card.open) : 0);
  cards.sort((a, b) => rank(a) - rank(b));

  return {
    status: 'content',
    cards,
    explanation: explanation?.generator === 'llm' ? displayText(explanation.text_tr) : null,
    summary: summaryStrip(results),
    sharedCause: cards.length > 1 ? allUnverifiedSameCause(results, mentions) : null,
    ingredients: ingredients.trim(),
  };
}

export function viewFromAnalysisError(error: unknown): Extract<ResultsView, { status: 'error' }> {
  const offline = error instanceof ApiError && error.kind === 'network';
  const failure = (message: TrKey, action: 'retry' | 'review' | 'profile' = 'retry') => (
    { status: 'error', title: t(offline ? 'errors.offlineTitle' : 'errors.noAnswerTitle'), offline, message: t(message), action } as const
  );
  if (!(error instanceof ApiError)) return failure('errors.generic');
  if (error.kind === 'network' || error.kind === 'timeout') return failure('errors.network');
  if (error.kind === 'invalid_response') return failure('errors.invalidResponse');
  if (error.status === 413) return { ...failure('errors.tooLong', 'review'), focusField: 'ingredients_text' };
  if (error.status === 422) return failure('errors.invalidRequest', 'profile');
  if (error.status === 429) {
    return error.retryAfterSeconds === undefined
      ? failure('errors.rateLimited')
      : { ...failure('errors.rateLimited'), retryAfterSeconds: error.retryAfterSeconds };
  }
  return failure(error.status !== undefined && error.status >= 500 ? 'errors.server' : 'errors.generic');
}
