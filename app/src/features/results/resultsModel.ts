import { ApiError } from '../../api/errors';
import type { AnalysisResponse, ConditionInfo, ConditionResult, Outcome } from '../../api/types';
import { t, type TrKey } from '../../i18n';
import { findForbidden } from '../../i18n/forbidden';
import { NUTRITION_FIELDS } from '../review/reviewModel';

export const OUTCOME_SEVERITY: Record<Outcome, number> = {
  NOT_SUITABLE: 1,
  CAUTION: 2,
  UNVERIFIED: 3,
  NO_ISSUE_FOUND: 4,
};

export interface ResultCard {
  conditionId: string;
  name: string;
  outcome: Outcome;
  label: string;
  summary: string | null;
  coverageNote: string;
  missingFields: string[];
  missingInputs: string[];
  accessibilityLabel: string;
}

export type ResultsView = { status: 'loading' } | { status: 'empty' }
  | { status: 'error'; message: string; action: 'retry' | 'review' | 'profile'; retryAfterSeconds?: number }
  | { status: 'content'; cards: ResultCard[]; explanation: string | null; showUnknownBanner: boolean };

export function sortResults(results: readonly ConditionResult[], selectedOrder: readonly string[]): ConditionResult[] {
  const rank = new Map(selectedOrder.map((id, index) => [id, index]));
  return [...results].sort((a, b) => (
    OUTCOME_SEVERITY[a.outcome] - OUTCOME_SEVERITY[b.outcome]
    || (rank.get(a.condition_id) ?? selectedOrder.length) - (rank.get(b.condition_id) ?? selectedOrder.length)
  ));
}

function allowedText(text?: string): string | null {
  return text !== undefined && findForbidden(text).length === 0 ? text : null;
}

/** Server coverage note, or a fixed line when it carries a forbidden word: the note itself must always be visible (07 §4 rule 2). */
export function coverageNoteText(note: string): string {
  return allowedText(note) ?? t('coverage.hidden');
}

export function viewFromAnalysis(
  response: AnalysisResponse,
  catalog: readonly ConditionInfo[],
  selectedOrder: readonly string[],
): ResultsView {
  const { results, explanation } = response;
  if (results.length === 0) {
    return { status: 'empty' };
  }

  const names = new Map(catalog.map(({ condition_id, name_tr }) => [condition_id, name_tr]));
  const cards = sortResults(results, selectedOrder).map((result): ResultCard => {
    const { condition_id: conditionId, outcome, reasons, coverage } = result;
    const name = names.get(conditionId) ?? conditionId;
    const label = t(`outcome.${outcome}`);
    const missingFields = [...(result.missing_inputs ?? [])];
    const missingInputs = missingFields.map((id) => {
      const field = NUTRITION_FIELDS.find(({ key }) => key === id);
      return field ? t(`nutrition.${field.key}`) : id;
    });

    return {
      conditionId,
      name,
      outcome,
      label,
      // The line under the badge comes from a reason that set this outcome, so it never reads against the badge.
      summary: allowedText((reasons.find((reason) => reason.outcome === outcome) ?? reasons[0])?.detail),
      coverageNote: coverageNoteText(coverage.note_tr),
      missingFields,
      missingInputs,
      accessibilityLabel: `${name}, ${label}`,
    };
  });

  return {
    status: 'content',
    cards,
    explanation: allowedText(explanation?.text_tr),
    showUnknownBanner: results.every(({ outcome }) => outcome === 'UNVERIFIED')
      && results.some(({ unknown_mentions }) => (unknown_mentions?.length ?? 0) > 0),
  };
}

export function viewFromAnalysisError(error: unknown): ResultsView {
  let message: TrKey = 'errors.generic';

  if (error instanceof ApiError) {
    if (error.kind === 'network' || error.kind === 'timeout') {
      message = 'errors.network';
    } else if (error.kind === 'invalid_response') {
      message = 'errors.invalidResponse';
    } else if (error.kind === 'http') {
      if (error.status === 413) {
        return { status: 'error', message: t('errors.tooLong'), action: 'review' };
      }
      if (error.status === 422) {
        return { status: 'error', message: t('errors.invalidRequest'), action: 'profile' };
      }
      if (error.status === 429) {
        if (error.retryAfterSeconds !== undefined) {
          return {
            status: 'error',
            message: t('errors.rateLimited'),
            action: 'retry',
            retryAfterSeconds: error.retryAfterSeconds,
          };
        }
        message = 'errors.rateLimited';
      } else if (error.status !== undefined && error.status >= 500) {
        message = 'errors.server';
      }
    }
  }

  return { status: 'error', message: t(message), action: 'retry' };
}
