import { fireEvent, render, screen } from '@testing-library/react-native';
import { ReviewScreen } from '../src/features/review/ReviewScreen';
import { t } from '../src/i18n';
import { getSession, resetSession, updateSession } from '../src/state/session';

beforeEach(() => {
  resetSession();
  updateSession({ selected: ['colyak', 'diyabet'] });
});

function analyzeButton() {
  return screen.getByRole('button', { name: t('review.analyze') });
}

describe('ReviewScreen (07 §3 Düzeltme)', () => {
  it('empty: "analyze" is disabled and says why', async () => {
    const onSubmit = jest.fn();
    await render(<ReviewScreen onSubmit={onSubmit} />);
    expect(analyzeButton().props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText(t('review.ingredientsRequired'))).toBeTruthy();
    expect(screen.getByText(t('review.nutritionNote'))).toBeTruthy();
    await fireEvent.press(analyzeButton());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('content: typed text and values land in the in-memory draft and "analyze" submits', async () => {
    const onSubmit = jest.fn();
    await render(<ReviewScreen onSubmit={onSubmit} />);
    await fireEvent.changeText(screen.getByLabelText(t('review.ingredientsLabel')), 'İçindekiler: buğday unu');
    await fireEvent.changeText(screen.getByLabelText(t('nutrition.sugars_g')), '4,5');
    await fireEvent.press(screen.getByRole('button', { name: t('review.basis.per_100ml') }));
    expect(getSession().draft).toEqual({
      ingredientsText: 'İçindekiler: buğday unu',
      basis: 'per_100ml',
      nutrition: { sugars_g: '4,5' },
    });
    expect(analyzeButton().props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(analyzeButton());
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('error: an invalid value is reported next to its field and blocks "analyze"', async () => {
    await render(<ReviewScreen onSubmit={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText(t('review.ingredientsLabel')), 'şeker');
    await fireEvent.changeText(screen.getByLabelText(t('nutrition.salt_g')), '-1');
    expect(screen.getByText(t('review.error.negative'))).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(t('nutrition.sodium_g')), '41');
    expect(screen.getByText(t('review.error.tooLarge', { max: 40 }))).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(t('nutrition.fat_g')), 'abc');
    expect(screen.getByText(t('review.error.invalid'))).toBeTruthy();
    expect(analyzeButton().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('error: text over 8000 characters is reported', async () => {
    await render(<ReviewScreen onSubmit={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText(t('review.ingredientsLabel')), 'a'.repeat(8001));
    expect(screen.getByText(t('review.error.tooLong'))).toBeTruthy();
    expect(analyzeButton().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('keeps the draft when the screen is opened again', async () => {
    updateSession({ draft: { ingredientsText: 'süt tozu', basis: 'per_100g', nutrition: { sugars_g: '12' } } });
    await render(<ReviewScreen onSubmit={jest.fn()} />);
    expect(screen.getByLabelText(t('review.ingredientsLabel')).props.value).toBe('süt tozu');
    expect(screen.getByLabelText(t('nutrition.sugars_g')).props.value).toBe('12');
  });

  it('highlights the field the result screen asked for (missing_inputs)', async () => {
    await render(<ReviewScreen onSubmit={jest.fn()} focusField="sodium_g" />);
    expect(screen.getByText(t('review.requestedField'))).toBeTruthy();
    expect(screen.getByLabelText(t('nutrition.sodium_g')).props.autoFocus).toBe(true);
  });

  it('"Metni düzelt": ingredients field in focus and the unknown mentions of the last answer listed', async () => {
    const analysis = JSON.parse(JSON.stringify(require('../src/api/mock/analysis-reviewed.json')));
    analysis.mentions.push({ id: 'm9', raw: 'xyzabc', normalized: 'xyzabc', kind: 'ingredient', parent_id: null, match: { method: 'unknown' } });
    analysis.results[0].unknown_mentions = ['m9'];
    updateSession({ analysis });
    await render(<ReviewScreen onSubmit={jest.fn()} focusField="ingredients_text" />);
    expect(screen.getByText(t('review.unknownMentions', { mentions: 'xyzabc' }))).toBeTruthy();
    expect(screen.getByLabelText(t('review.ingredientsLabel')).props.autoFocus).toBe(true);
  });

  it('no unknown-mention line without unknown mentions, or without the "Metni düzelt" request', async () => {
    await render(<ReviewScreen onSubmit={jest.fn()} focusField="ingredients_text" />);
    expect(screen.queryByText(/Tanınmayan ifadeler/)).toBeNull();

    const analysis = JSON.parse(JSON.stringify(require('../src/api/mock/analysis-reviewed.json')));
    analysis.mentions.push({ id: 'm9', raw: 'xyzabc', normalized: 'xyzabc', kind: 'ingredient', parent_id: null, match: { method: 'unknown' } });
    analysis.results[0].unknown_mentions = ['m9'];
    updateSession({ analysis });
    await render(<ReviewScreen onSubmit={jest.fn()} />);
    expect(screen.queryByText(/Tanınmayan ifadeler/)).toBeNull();
    await render(<ReviewScreen onSubmit={jest.fn()} focusField="sodium_g" />);
    expect(screen.queryByText(/Tanınmayan ifadeler/)).toBeNull();
  });
});
