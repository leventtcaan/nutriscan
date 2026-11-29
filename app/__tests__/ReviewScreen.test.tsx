import { StyleSheet } from 'react-native';
import conditions from '../src/api/mock/conditions.json';
import { colors } from '../src/theme';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ReviewScreen } from '../src/features/review/ReviewScreen';
import { t } from '../src/i18n';
import { getSession, resetSession, updateSession } from '../src/state/session';

beforeEach(() => {
  resetSession();
  updateSession({ selected: ['colyak', 'diyabet'], catalog: conditions.conditions });
});

function analyzeButton() {
  return screen.getByRole('button', { name: t('review.analyze') });
}

describe('ReviewScreen (07 §3 Düzeltme)', () => {
  it('empty: "analyze" is disabled and says why', async () => {
    const onSubmit = jest.fn();
    await render(<ReviewScreen onSubmit={onSubmit} />);
    expect(analyzeButton().props.accessibilityState).toMatchObject({ disabled: true });
    const hint = screen.getByText(t('review.ingredientsRequired'));
    expect(StyleSheet.flatten(hint.props.style).color).toBe(colors.light.mutedText);
    expect(screen.queryByText(t('review.error.tooLong'))).toBeNull();
    expect(screen.getByText(t('review.nutritionNote'))).toBeTruthy();
    await fireEvent.press(analyzeButton());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('initially opens the union of selected nutrition fields and keeps other inputs collapsed', async () => {
    updateSession({ selected: ['colyak', 'diyabet', 'hipertansiyon', 'kronik_bobrek'] });
    await render(<ReviewScreen onSubmit={jest.fn()} />);
    expect(screen.getAllByLabelText(t('nutrition.sugars_g'))).toHaveLength(1);
    expect(screen.getAllByLabelText('Tuz (g)')).toHaveLength(1);
    for (const field of ['energy_kcal', 'carbohydrate_g', 'sodium_g', 'protein_g', 'fat_g', 'saturated_fat_g'] as const) {
      expect(screen.queryByLabelText(t(`nutrition.${field}`))).toBeNull();
    }
    const other = screen.getByRole('button', { name: t('review.otherNutrition') });
    expect(other.props.accessibilityState.expanded).toBe(false);
    await fireEvent.press(other);
    expect(screen.getByLabelText(t('nutrition.sodium_g'))).toBeTruthy();
    expect(screen.getAllByLabelText('Tuz (g)')).toHaveLength(1);
  });

  it('renders ingredients, required nutrition, and collapsed other nutrition in that order', async () => {
    await render(<ReviewScreen onSubmit={jest.fn()} />);
    const headings = screen.getAllByRole('header');
    expect(headings.map((heading) => heading.props.children)).toEqual([
      t('review.ingredientsLabel'), t('review.nutritionTitle'),
    ]);
    const otherLabel = t('review.otherNutrition');
    const disclosure = screen.getByText(t('common.expand', { label: otherLabel }));
    expect(screen.getAllByText(/^(İçindekiler metni|Seçtiğiniz durumlar için gerekenler|Diğer besin değerleri ›)$/u))
      .toEqual([...headings, disclosure]);
    expect(screen.getByRole('button', { name: otherLabel }).props.accessibilityState.expanded).toBe(false);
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
    await fireEvent.press(screen.getByRole('button', { name: t('review.otherNutrition') }));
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

  it.each([
    ['sugars_g', false],
    ['fat_g', true],
  ] as const)('keeps the inline error for %s when Review is reopened', async (field, optional) => {
    const otherNutrition = () => screen.getByRole('button', { name: t('review.otherNutrition') });
    const fieldInput = () => screen.getByLabelText(t(`nutrition.${field}`));
    const first = await render(<ReviewScreen onSubmit={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText(t('review.ingredientsLabel')), 'şeker');
    if (optional) await fireEvent.press(otherNutrition());
    await fireEvent.changeText(fieldInput(), '-1');
    expect(screen.getByText(t('review.error.negative'))).toBeTruthy();
    await first.unmount();

    await render(<ReviewScreen onSubmit={jest.fn()} />);
    if (optional) {
      expect(otherNutrition().props.accessibilityState.expanded).toBe(false);
      await fireEvent.press(otherNutrition());
    }
    expect(fieldInput().props.value).toBe('-1');
    expect(fieldInput().props.accessibilityHint).toBe(t('review.error.negative'));
    expect(screen.getByText(t('review.error.negative'))).toBeTruthy();
    expect(analyzeButton()).toBeDisabled();
    await fireEvent.changeText(fieldInput(), '1');
    expect(screen.queryByText(t('review.error.negative'))).toBeNull();
    expect(analyzeButton()).toBeEnabled();
  });

  it('focuses salt when a sodium requirement is passed explicitly', async () => {
    await render(<ReviewScreen onSubmit={jest.fn()} focusField="sodium_g" />);
    expect(screen.getByText(t('review.requestedField'))).toBeTruthy();
    expect(screen.queryByLabelText(t('nutrition.sugars_g'))).toBeNull();
    expect(screen.getByRole('button', { name: t('review.otherNutrition') }).props.accessibilityState.expanded).toBe(false);
    expect(screen.getByLabelText('Tuz (g)').props.autoFocus).toBe(true);
    expect(screen.queryByLabelText(t('nutrition.sodium_g'))).toBeNull();
  });

  it('"Metni düzelt": ingredients field in focus and the unknown mentions of the last answer listed', async () => {
    const analysis = JSON.parse(JSON.stringify(require('../src/api/mock/analysis-reviewed.json')));
    analysis.mentions.push({ id: 'm9', raw: 'xyzabc', normalized: 'xyzabc', kind: 'ingredient', parent_id: null, match: { method: 'unknown' } });
    analysis.results[0].unknown_mentions = ['m9'];
    updateSession({ analysis });
    await render(<ReviewScreen onSubmit={jest.fn()} focusField="ingredients_text" />);
    expect(screen.getByText(t('review.unknownMentions'))).toBeTruthy();
    const chip = screen.getByRole('button', { name: t('review.unknownEdit', { mention: 'xyzabc' }) });
    expect(chip).toHaveTextContent('xyzabc');
    await fireEvent.press(chip);
    expect(screen.getByLabelText(t('review.ingredientsLabel')).props.autoFocus).toBe(true);
  });

  it('no unknown-mention line without unknown mentions, or without the "Metni düzelt" request', async () => {
    await render(<ReviewScreen onSubmit={jest.fn()} focusField="ingredients_text" />);
    expect(screen.queryByText(/Tanınmayan ifadeler/)).toBeNull();

    const analysis = JSON.parse(JSON.stringify(require('../src/api/mock/analysis-reviewed.json')));
    analysis.mentions.push({ id: 'm9', raw: 'xyzabc', normalized: 'xyzabc', kind: 'ingredient', parent_id: null, match: { method: 'unknown' } });
    analysis.results[0].unknown_mentions = ['m9'];
    await act(() => updateSession({ analysis }));
    await render(<ReviewScreen onSubmit={jest.fn()} />);
    expect(screen.queryByText(/Tanınmayan ifadeler/)).toBeNull();
    await render(<ReviewScreen onSubmit={jest.fn()} focusField="sodium_g" />);
    expect(screen.queryByText(/Tanınmayan ifadeler/)).toBeNull();
  });
});
