import { viewFromResponse, viewFromError, conditionRuleNote } from '../src/features/conditions/conditionsView';
import { ApiError } from '../src/api/errors';
import fixture from '../src/api/mock/conditions.json';
import { t } from '../src/i18n';

describe('condition list view model', () => {
  it('content when the list has items, in API order', () => {
    const view = viewFromResponse(fixture as never);
    expect(view.status).toBe('content');
    if (view.status === 'content') {
      expect(view.conditions.map((c) => c.condition_id)).toEqual(fixture.conditions.map((c) => c.condition_id));
    }
  });

  it('empty when the list is empty', () => {
    expect(viewFromResponse({ ...(fixture as never as object), conditions: [] } as never).status).toBe('empty');
  });

  it('error carries a Turkish message for a network error', () => {
    const view = viewFromError(new ApiError('network', 'x'));
    expect(view).toEqual({ status: 'error', message: t('errors.network') });
  });

  it('error maps 429 and 500 to their own messages', () => {
    expect(viewFromError(new ApiError('http', 'x', { status: 429 }))).toEqual({ status: 'error', message: t('errors.rateLimited') });
    expect(viewFromError(new ApiError('http', 'x', { status: 500 }))).toEqual({ status: 'error', message: t('errors.server') });
  });

  it('error falls back to the generic message for anything else', () => {
    expect(viewFromError(new Error('boom'))).toEqual({ status: 'error', message: t('errors.generic') });
  });

  it('a condition without active rules gets the FR-13 note; one with rules gets none', () => {
    const base = fixture.conditions[0];
    expect(conditionRuleNote({ ...base, active_rules: 0 })).toBe(t('conditions.noActiveRules'));
    expect(conditionRuleNote({ ...base, active_rules: 3 })).toBeNull();
  });
});
