import { ApiError } from '../src/api/errors';
import conditionsFixture from '../src/api/mock/conditions.json';
import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import type { AnalysisResponse, ConditionInfo, ConditionResult, Outcome } from '../src/api/types';
import { viewFromWhy } from '../src/features/why/whyModel';
import { t } from '../src/i18n';
import {
  OUTCOME_SEVERITY,
  sortResults,
  viewFromAnalysis,
  resultNotice, viewFromAnalysisError,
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
  it('uses the profile name and the reason that set the outcome', () => {
    const colyak = content(reviewed).cards.find((c) => c.conditionId === 'colyak')!;
    expect(colyak.name).toBe('Çölyak');
    expect(colyak.line.text).toBe('Etikette “buğday unu” yazıyor.');
    expect(colyak.accessibilityLabel).toBe('Çölyak, Uygun değil');
  });

  it('uses a human-readable fallback when the condition is not in the catalog', () => {
    const response = copy();
    response.results = [result('yeni_durum', 'UNVERIFIED')];
    expect(content(response, ['yeni_durum']).cards[0].name).toBe(t('conditions.unknownName'));
  });

  it('turns missing_inputs into labelled fields (FR-7)', () => {
    const ht = content(reviewed).cards.find((c) => c.conditionId === 'hipertansiyon')!;
    expect(ht.line).toEqual({
      action: { kind: 'add_nutrient', field: 'salt_g' },
      text: 'Sonuç için tuz (ya da sodyum) değeri gerekiyor.',
    });
  });

  it('a card without reasons gives a neutral explanation', () => {
    const response = copy();
    response.results = [result('colyak', 'UNVERIFIED')];
    expect(content(response, ['colyak']).cards[0].line).toEqual({ text: t('outcomeLine.uncertain'), action: null });
  });
});

describe('server text guard (07 §4 rule 4, second line of defence)', () => {
  it('shows a clean LLM explanation', () => {
    const response = copy();
    const text = 'Sonuçların ayrıntıları kartlarda yer alıyor.';
    response.explanation = { text_tr: text, generator: 'llm' };
    expect(content(response).explanation).toBe(text);
  });

  it('hides the explanation when the response has none', () => {
    const response = copy();
    delete response.explanation;
    expect(content(response).explanation).toBeNull();
  });

  it('hides an explanation with a forbidden word and uses the outcome fallback for a blocked summary', () => {
    const response = copy();
    response.explanation = { text_tr: 'Bu ürün güvenlidir.', generator: 'llm' };
    Object.assign(response.results[0].reasons[0], { rule_type: 'claim', detail: 'zararlı içerik' });
    const view = content(response);
    expect(view.explanation).toBeNull();
    expect(view.cards.find((c) => c.conditionId === 'colyak')!.line.text).toBe(t('outcomeLine.fallback.NOT_SUITABLE'));
  });
});

describe('shared results and unknown-mention action (07 §11.3)', () => {
  it('keeps distinct cards if only one unverified result names unknown mentions', () => {
    const response = copy();
    response.results = [
      { ...result('colyak', 'UNVERIFIED'), unknown_mentions: ['m2'] },
      result('diyabet', 'UNVERIFIED'),
    ];
    const view = content(response, ['colyak', 'diyabet']);
    expect(view.sharedCause).toBeNull();
    expect(view.cards.map(({ line }) => line.action)).toEqual([{ kind: 'fix_text' }, null]);
  });

  it('groups results with zero active rules and gives no edit action', () => {
    const response = copy();
    const coverage = { active_rules: 0, note_tr: 'Kapsam notu.' };
    response.results = [
      { ...result('colyak', 'UNVERIFIED'), coverage },
      { ...result('diyabet', 'UNVERIFIED'), coverage },
    ];
    const view = content(response, ['colyak', 'diyabet']);
    expect(view.sharedCause).toBe('no_rules');
    expect(view.cards.map(({ line }) => line.action)).toEqual([null, null]);
  });

  it('does not combine an unverified result with a different outcome', () => {
    const response = copy();
    response.results = [{ ...result('colyak', 'UNVERIFIED'), unknown_mentions: ['m2'] }, result('diyabet', 'CAUTION')];
    const view = content(response, ['colyak', 'diyabet']);
    expect(view.sharedCause).toBeNull();
    expect(view.cards.map(({ line }) => line.action)).toEqual([null, { kind: 'fix_text' }]);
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
    expect(viewFromAnalysisError(error)).toMatchObject({
      status: 'error', message: t(key), action, ...(key === 'errors.tooLong' && { focusField: 'ingredients_text' }),
    });
  });
});

it('never states a trace warning as an ingredient', () => {
  const response = copy();
  response.mentions.push({ id: 'm90', raw: 'süt', normalized: 'süt', kind: 'may_contain', match: { method: 'exact' } });
  const milk = response.results.find((r) => r.condition_id === 'laktoz_intoleransi')!;
  milk.outcome = 'CAUTION';
  milk.reasons = [{ ...milk.reasons[0], outcome: 'CAUTION', mention_ids: ['m90'] }];
  expect(content(response).cards.find((c) => c.conditionId === 'laktoz_intoleransi')!.words).toEqual(['süt içerebilir']);
});

describe('what every result says about itself', () => {
  const demo = { disclaimer: 'Demo: kurallar ekip onayında. Teşhis değildir.' };
  it('shows a demo declared by the service even without the app flag, and only one line with it', () => {
    for (const client of [{}, { testRules: true }]) {
      expect(resultNotice(client, demo)).toEqual({ pinned: demo.disclaimer, disclaimer: null });
    }
  });
  it('a recorded answer says so in demo mode too', () => {
    const { pinned } = resultNotice({ testRules: true, recordedExample: true }, null);
    expect(pinned).toContain(t('results.testRules'));
    expect(pinned).toContain(t('results.recordedExample'));
  });
  it('keeps the flag notice when the service is silent, and always has a disclaimer', () => {
    expect(resultNotice({ testRules: true }, { disclaimer: 'Tıbbi tavsiye değildir.' }))
      .toEqual({ pinned: t('results.testRules'), disclaimer: 'Tıbbi tavsiye değildir.' });
    expect(resultNotice({}, null)).toEqual({ pinned: null, disclaimer: t('disclaimer') });
  });
});

it('names a lost connection only when the request could not be sent', () => {
  expect(viewFromAnalysisError(new ApiError('network', 'x'))).toMatchObject({ offline: true, title: t('errors.offlineTitle') });
  expect(viewFromAnalysisError(new ApiError('timeout', 'x'))).toMatchObject({ offline: false, title: t('errors.noAnswerTitle') });
});

describe('analysis errors added in #35', () => {
  it('invalid_response → its own message, retry', () => {
    expect(viewFromAnalysisError(new ApiError('invalid_response', 'x'))).toMatchObject({
      status: 'error', message: t('errors.invalidResponse'), action: 'retry',
    });
  });

  it('429 carries Retry-After seconds into the view; without it no countdown', () => {
    expect(viewFromAnalysisError(new ApiError('http', 'x', { status: 429, retryAfterSeconds: 7 }))).toMatchObject({
      status: 'error', message: t('errors.rateLimited'), action: 'retry', retryAfterSeconds: 7,
    });
    expect(viewFromAnalysisError(new ApiError('http', 'x', { status: 429 }))).toMatchObject({
      status: 'error', message: t('errors.rateLimited'), action: 'retry',
    });
  });
});

describe('review findings on the result card (#35)', () => {
  it('a blocked coverage note has a fallback in Why while the result badge stays', () => {
    const response = copy();
    response.results.find((r) => r.condition_id === 'laktoz_intoleransi')!.coverage.note_tr = 'Bu ürün güvenlidir';
    const card = content(response).cards.find((c) => c.conditionId === 'laktoz_intoleransi')!;
    const why = viewFromWhy(response, 'laktoz_intoleransi', []);
    expect(why.status === 'content' && why.coverageNote).toBe(t('coverage.hidden'));
    expect(card.label).toBe('Engel bulunmadı');
  });

  it('the summary comes from a reason with the card\'s own outcome, not just the first reason', () => {
    const response = copy();
    const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
    const decisive = celiac.reasons[0];
    celiac.reasons = [{ ...decisive, rule_id: 'CEL-02', outcome: 'NO_ISSUE_FOUND', detail: 'beyan bulunmadı' }, decisive];
    const card = content(response).cards.find((c) => c.conditionId === 'colyak')!;
    expect(card.line.text).toBe('Etikette “buğday unu” yazıyor.');
  });

  it('a reason for a different outcome cannot explain the result', () => {
    const response = copy();
    const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
    celiac.reasons = [{ ...celiac.reasons[0], outcome: 'CAUTION', detail: 'ilk' }];
    expect(content(response).cards.find((c) => c.conditionId === 'colyak')!.line.text).toBe(t('outcomeLine.fallback.NOT_SUITABLE'));
  });
});

describe('NO_ISSUE_FOUND always carries its scope (07 §4.2, §11.1 madde 4)', () => {
  it('adds the fixed scope note to every "Engel bulunmadı" card and to no other card', () => {
    const response = JSON.parse(JSON.stringify(reviewed)) as AnalysisResponse;
    response.results[0].outcome = 'NO_ISSUE_FOUND';
    const view = content(response);
    for (const card of view.cards) {
      expect(card.scopeNote).toBe(card.outcome === 'NO_ISSUE_FOUND' ? t('results.noIssueScope') : null);
    }
    expect(view.cards.some((c) => c.outcome === 'NO_ISSUE_FOUND')).toBe(true);
  });
});
