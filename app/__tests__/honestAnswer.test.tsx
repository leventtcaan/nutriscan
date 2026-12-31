import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AnalysisResponse } from '../src/api/types';
import { readFrom, withUnreadLines } from '../src/features/results/outcomeExplanation';
import { type ResultCard, viewFromAnalysis } from '../src/features/results/resultsModel';
import { TextScreen } from '../src/features/review/TextScreen';
import { t } from '../src/i18n';
import { getSession, resetSession, startFromRecord } from '../src/state/session';

const oats = {
  barcode: '1', name: 'Deneme Yulaf', brand: null, ingredients_text: null, name_foods: 'yulaf',
  label: { seen_on: '2026-12-29', source: 'x', url: 'https://example.org' },
} as unknown as Parameters<typeof startFromRecord>[0];

const answer = {
  mentions: [{ id: 'm1', raw: 'yulaf', normalized: 'yulaf', kind: 'ingredient', parent_id: null, match: { method: 'exact', concept_id: 'en:oat' } }],
  results: [{
    condition_id: 'colyak', outcome: 'NOT_SUITABLE', outcome_label_tr: 'Uygun değil', unknown_mentions: [], missing_inputs: [], coverage: { note_tr: '' },
    reasons: [{ rule_id: 'CEL-05', rule_version: '1', rule_type: 'presence', outcome: 'NOT_SUITABLE', detail: 'x', mention_ids: ['m1'], source: { document: 'x' } }],
  }],
} as unknown as AnalysisResponse;

const card = (response: AnalysisResponse): ResultCard => {
  const view = viewFromAnalysis(response, [], ['colyak']);
  if (view.status !== 'content') throw new Error(view.status);
  return view.cards[0];
};

describe('an answer that rests on the name alone', () => {
  it('says so first, and keeps the outcome', () => {
    const named = card(withUnreadLines(answer, 'name'));
    expect(named).toMatchObject({ outcome: 'NOT_SUITABLE', label: 'Uygun değil', headline: 'Adında yulaf var', words: [] });
    expect(named.line.text).toBe(t('record.nameFound'));
  });

  it('is not said when the word may come from a sentence of the pack', () => {
    expect(readFrom({ ...oats, pack_statements: ['Süt içerir.'] })).toBe('statements');
    expect(card(withUnreadLines(answer, 'statements'))).toMatchObject({ outcome: 'NOT_SUITABLE', headline: null, words: ['yulaf'] });
    const open = { ...answer, results: answer.results.map((result) => ({ ...result, outcome: 'UNVERIFIED' as const, reasons: [] })) };
    expect(card(withUnreadLines(open, 'statements')).headline).toBe(t('open.nameOnly'));
  });

  it('is not said of a list somebody read', () => {
    expect(card(withUnreadLines(answer, 'record'))).toMatchObject({ headline: null, words: ['yulaf'] });
    expect(card(answer).headline).toBeNull();
  });
});

describe('writing the list of a product known by its name alone', () => {
  beforeEach(() => resetSession());

  it('starts empty: the name is no list, and must not be confirmed as one', async () => {
    startFromRecord(oats);
    const onSubmit = jest.fn();
    await render(<TextScreen onSubmit={onSubmit} onBack={jest.fn()} />);
    expect(screen.getByLabelText(t('text.label')).props.defaultValue ?? '').toBe('');
    expect(screen.queryByText(t('text.unread'))).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t('text.submit') }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(getSession()).toMatchObject({ unread: true, record: { name: 'Deneme Yulaf' } });
  });

  it('keeps a warning of the pack that was known before the list was typed', async () => {
    startFromRecord({ ...oats, pack_statements: ['Eser miktarda süt içerebilir.'] });
    await render(<TextScreen onSubmit={jest.fn()} onBack={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText(t('text.label')), 'Mısır, tuz');
    await fireEvent.press(screen.getByRole('button', { name: t('text.submit') }));
    expect(getSession()).toMatchObject({ record: null, draft: { ingredientsText: 'Mısır, tuz\nEser miktarda süt içerebilir.' } });
  });

  it('still opens the recorded list for a product that has one', async () => {
    startFromRecord({ ...oats, ingredients_text: 'Yulaf, şeker' });
    await render(<TextScreen onSubmit={jest.fn()} onBack={jest.fn()} />);
    expect(screen.getByLabelText(t('text.label')).props.defaultValue).toContain('Yulaf, şeker');
  });
});
