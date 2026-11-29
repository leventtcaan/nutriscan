import { ApiError } from '../src/api/errors';
import conditionsFixture from '../src/api/mock/conditions.json';
import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import type { AnalysisResponse, ConditionInfo, ConditionResult, Outcome } from '../src/api/types';
import { t } from '../src/i18n';
import {
  OUTCOME_SEVERITY,
  sortResults,
  viewFromAnalysis,
  viewFromAnalysisError,
} from '../src/features/results/resultsModel';

const catalog = conditionsFixture.conditions as ConditionInfo[];
const reviewed = reviewedFixture as AnalysisResponse;
const allIds = reviewed.results.map((r) => r.condition_id);

function copy(): AnalysisResponse {
  return JSON.parse(JSON.stringify(reviewed)) as AnalysisResponse;
}

function result(condition_id: string, outcome: Outcome): ConditionResult {
  return {
    condition_id,
    outcome,
    outcome_label_tr: t(`outcome.${outcome}`) as ConditionResult['outcome_label_tr'],
    reasons: [],
    coverage: { active_rules: 1, note_tr: 'not' },
  };
}

function content(response: AnalysisResponse, order: readonly string[] = allIds) {
  const view = viewFromAnalysis(response, catalog, order);
  if (view.status !== 'content') {
    throw new Error(`expected content, got ${view.status}`);
  }
  return view;
}

describe('outcome labels (07 §4 rule 3)', () => {
  it('the recorded fixture covers all four outcomes', () => {
    expect(new Set(reviewed.results.map((r) => r.outcome))).toEqual(
      new Set(['NOT_SUITABLE', 'CAUTION', 'NO_ISSUE_FOUND', 'UNVERIFIED']),
    );
  });

  it('the label comes from the enum and equals the server label for every recorded result', () => {
    for (const card of content(reviewed).cards) {
      const server = reviewed.results.find((r) => r.condition_id === card.conditionId)!;
      expect(card.label).toBe(t(`outcome.${card.outcome}`));
      expect(card.label).toBe(server.outcome_label_tr);
    }
  });

  it('the badge follows outcome, never outcome_label_tr or reason text', () => {
    const response = copy();
    response.results = [{ ...result('colyak', 'NO_ISSUE_FOUND'), outcome_label_tr: 'Uygun değil' as const }];
    response.results[0].reasons = [
      { rule_id: 'X', rule_type: 'presence', outcome: 'NOT_SUITABLE', detail: 'Uygun değil', source: { document: 'd' } },
    ];
    const [card] = content(response, ['colyak']).cards;
    expect(card.outcome).toBe('NO_ISSUE_FOUND');
    expect(card.label).toBe('Engel bulunmadı');
  });
});

describe('sorting (07 §4 rule 6)', () => {
  it('severity order is NOT_SUITABLE > CAUTION > UNVERIFIED > NO_ISSUE_FOUND', () => {
    expect(OUTCOME_SEVERITY).toEqual({ NOT_SUITABLE: 1, CAUTION: 2, UNVERIFIED: 3, NO_ISSUE_FOUND: 4 });
  });

  it('sorts by severity, then by profile order, whatever the API order is', () => {
    const results = [
      result('a', 'NO_ISSUE_FOUND'),
      result('b', 'UNVERIFIED'),
      result('c', 'CAUTION'),
      result('d', 'UNVERIFIED'),
      result('e', 'NOT_SUITABLE'),
    ];
    const ids = (order: string[]) => sortResults(results, order).map((r) => r.condition_id);
    expect(ids(['a', 'b', 'c', 'd', 'e'])).toEqual(['e', 'c', 'b', 'd', 'a']);
    expect(ids(['d', 'c', 'b', 'a', 'e'])).toEqual(['e', 'c', 'd', 'b', 'a']);
  });

  it('hides no card: every result, including NO_ISSUE_FOUND, becomes a card', () => {
    expect(content(reviewed).cards).toHaveLength(reviewed.results.length);
  });
});

describe('card content (07 §4 rule 5)', () => {
  it('uses the profile name, the first reason as summary and the coverage note', () => {
    const colyak = content(reviewed).cards.find((c) => c.conditionId === 'colyak')!;
    expect(colyak.name).toBe('Çölyak');
    expect(colyak.summary).toBe(reviewed.results[0].reasons[0].detail);
    expect(colyak.coverageNote).toBe(reviewed.results[0].coverage.note_tr);
    expect(colyak.accessibilityLabel).toBe('Çölyak, Uygun değil');
  });

  it('falls back to the id when the condition is not in the catalog', () => {
    const response = copy();
    response.results = [result('yeni_durum', 'UNVERIFIED')];
    expect(content(response, ['yeni_durum']).cards[0].name).toBe('yeni_durum');
  });

  it('turns missing_inputs into labelled fields (FR-7)', () => {
    const ht = content(reviewed).cards.find((c) => c.conditionId === 'hipertansiyon')!;
    expect(ht.missingFields).toEqual(['sodium_g']);
    expect(ht.missingInputs).toEqual([t('nutrition.sodium_g')]);
  });

  it('a card without reasons has no summary', () => {
    const response = copy();
    response.results = [result('colyak', 'UNVERIFIED')];
    expect(content(response, ['colyak']).cards[0].summary).toBeNull();
  });
});

describe('server text guard (07 §4 rule 4, second line of defence)', () => {
  it('shows the explanation when it is clean', () => {
    expect(content(reviewed).explanation).toBe(reviewed.explanation!.text_tr);
  });

  it('hides the explanation when the response has none', () => {
    const response = copy();
    delete response.explanation;
    expect(content(response).explanation).toBeNull();
  });

  it('hides an explanation or a summary that contains a forbidden word', () => {
    const response = copy();
    response.explanation = { text_tr: 'Bu ürün güvenlidir.', generator: 'llm' };
    response.results[0].reasons[0].detail = 'zararlı içerik';
    const view = content(response);
    expect(view.explanation).toBeNull();
    expect(view.cards.find((c) => c.conditionId === 'colyak')!.summary).toBeNull();
  });
});

describe('unknown-mention banner (07 §3 edge case 3)', () => {
  it('shows when every result is UNVERIFIED and some have unknown mentions', () => {
    const response = copy();
    response.results = [
      { ...result('colyak', 'UNVERIFIED'), unknown_mentions: ['m2'] },
      result('diyabet', 'UNVERIFIED'),
    ];
    expect(content(response, ['colyak', 'diyabet']).showUnknownBanner).toBe(true);
  });

  it('does not show when everything is UNVERIFIED only for lack of rules', () => {
    const response = copy();
    response.results = [result('colyak', 'UNVERIFIED'), result('diyabet', 'UNVERIFIED')];
    expect(content(response, ['colyak', 'diyabet']).showUnknownBanner).toBe(false);
  });

  it('does not show when some result is not UNVERIFIED', () => {
    const response = copy();
    response.results = [{ ...result('colyak', 'UNVERIFIED'), unknown_mentions: ['m2'] }, result('diyabet', 'CAUTION')];
    expect(content(response, ['colyak', 'diyabet']).showUnknownBanner).toBe(false);
  });
});

describe('empty and error states (07 §3 Sonuç)', () => {
  it('an empty results array is the empty state', () => {
    const response = copy();
    response.results = [];
    expect(viewFromAnalysis(response, catalog, allIds)).toEqual({ status: 'empty' });
  });

  it.each([
    [new ApiError('network', 'x'), 'errors.network', 'retry'],
    [new ApiError('timeout', 'x'), 'errors.network', 'retry'],
    [new ApiError('http', 'x', { status: 429 }), 'errors.rateLimited', 'retry'],
    [new ApiError('http', 'x', { status: 413 }), 'errors.tooLong', 'review'],
    [new ApiError('http', 'x', { status: 422 }), 'errors.invalidRequest', 'profile'],
    [new ApiError('http', 'x', { status: 500 }), 'errors.server', 'retry'],
    [new ApiError('invalid_response', 'x'), 'errors.invalidResponse', 'retry'],
    [new Error('boom'), 'errors.generic', 'retry'],
  ] as const)('%p → %s, action %s', (error, key, action) => {
    expect(viewFromAnalysisError(error)).toEqual({ status: 'error', message: t(key), action });
  });
});

describe('analysis errors added in #35', () => {
  it('invalid_response → its own message, retry', () => {
    expect(viewFromAnalysisError(new ApiError('invalid_response', 'x'))).toEqual({
      status: 'error', message: t('errors.invalidResponse'), action: 'retry',
    });
  });

  it('429 carries Retry-After seconds into the view; without it no countdown', () => {
    expect(viewFromAnalysisError(new ApiError('http', 'x', { status: 429, retryAfterSeconds: 7 }))).toEqual({
      status: 'error', message: t('errors.rateLimited'), action: 'retry', retryAfterSeconds: 7,
    });
    expect(viewFromAnalysisError(new ApiError('http', 'x', { status: 429 }))).toEqual({
      status: 'error', message: t('errors.rateLimited'), action: 'retry',
    });
  });
});

describe('review findings on the result card (#35)', () => {
  it('a coverage note with a forbidden word is replaced by a fixed line; the card stays', () => {
    const response = copy();
    response.results.find((r) => r.condition_id === 'laktoz_intoleransi')!.coverage.note_tr = 'Bu ürün güvenlidir';
    const card = content(response).cards.find((c) => c.conditionId === 'laktoz_intoleransi')!;
    expect(card.coverageNote).toBe(t('coverage.hidden'));
    expect(card.label).toBe('Engel bulunmadı');
  });

  it('the summary comes from a reason with the card\'s own outcome, not just the first reason', () => {
    const response = copy();
    const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
    const decisive = celiac.reasons[0];
    celiac.reasons = [{ ...decisive, rule_id: 'CEL-02', outcome: 'NO_ISSUE_FOUND', detail: 'beyan bulunmadı' }, decisive];
    const card = content(response).cards.find((c) => c.conditionId === 'colyak')!;
    expect(card.summary).toBe(decisive.detail);
  });

  it('no reason with the card\'s outcome → the first reason is the summary', () => {
    const response = copy();
    const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
    celiac.reasons = [{ ...celiac.reasons[0], outcome: 'CAUTION', detail: 'ilk' }];
    expect(content(response).cards.find((c) => c.conditionId === 'colyak')!.summary).toBe('ilk');
  });
});
