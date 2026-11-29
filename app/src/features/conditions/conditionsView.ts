import { ApiError } from '../../api/errors';
import type { ConditionInfo, ConditionsResponse } from '../../api/types';
import { t, type TrKey } from '../../i18n';

export type ConditionsView =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error'; message: string; offline?: boolean }
  | { status: 'content'; conditions: ConditionInfo[] };

export function viewFromResponse({ conditions }: ConditionsResponse): ConditionsView {
  return conditions.length === 0 ? { status: 'empty' } : { status: 'content', conditions };
}

export function viewFromError(error: unknown): Extract<ConditionsView, { status: 'error' }> {
  let message: TrKey = 'errors.generic';

  if (error instanceof ApiError) {
    if (error.kind === 'network' || error.kind === 'timeout') {
      message = 'errors.network';
    } else if (error.kind === 'http' && error.status === 429) {
      message = 'errors.rateLimited';
    } else if (error.kind === 'http' && error.status !== undefined && error.status >= 500) {
      message = 'errors.server';
    }
  }

  return { status: 'error', message: t(message) };
}

export function conditionRuleNote(condition: ConditionInfo): string | null {
  return condition.active_rules === 0 ? t('conditions.noActiveRules') : null;
}
