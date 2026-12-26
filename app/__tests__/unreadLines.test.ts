import reviewed from '../src/api/mock/analysis-reviewed.json';
import type { AnalysisResponse } from '../src/api/types';
import { withUnreadLines } from '../src/features/results/outcomeExplanation';
import { viewFromAnalysis } from '../src/features/results/resultsModel';
import { viewFromWhy } from '../src/features/why/whyModel';
import { t } from '../src/i18n';
import conditions from '../src/api/mock/conditions.json';

const response = reviewed as AnalysisResponse;

describe('a photo with unread lines never reads as "Engel bulunmadı"', () => {
  const shown = withUnreadLines({ ...response, explanation: { generator: 'llm', text_tr: 'Laktoz: Engel bulunmadı.' } });

  it('turns only that outcome into "Doğrulanamadı", says why and offers the text', () => {
    const view = viewFromAnalysis(shown, conditions.conditions, []);
    if (view.status !== 'content') throw new Error('expected content');
    expect(view.cards.map((card) => card.outcome)).not.toContain('NO_ISSUE_FOUND');
    const lactose = view.cards.find((card) => card.conditionId === 'laktoz_intoleransi')!;
    expect(lactose).toMatchObject({ outcome: 'UNVERIFIED', line: { text: t('outcomeLine.unreadLines'), action: { kind: 'fix_text' } } });
    expect(view.cards.find((card) => card.conditionId === 'colyak')!.outcome).toBe('NOT_SUITABLE');
    expect(view.explanation).toBeNull();
  });

  it('leaves no trace of it on "Neden?" either, not even as another check', () => {
    for (const { condition_id } of response.results) {
      expect(JSON.stringify(viewFromWhy(shown, condition_id, conditions.conditions))).not.toMatch(/Engel bulunmadı|NO_ISSUE_FOUND/);
    }
  });

  it('does not touch the answer it was given', () => {
    expect(response.results.some(({ outcome }) => outcome === 'NO_ISSUE_FOUND')).toBe(true);
  });
});
