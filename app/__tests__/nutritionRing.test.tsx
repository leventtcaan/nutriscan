import { fireEvent, render, screen } from '@testing-library/react-native';
import { NutritionCard } from '../src/features/nutrition/NutritionCard';
import { levelOf, ringAllowed, ringValues, shownAmount } from '../src/features/nutrition/ring';
import type { Draft } from '../src/state/session';

const draft = (nutrition: Draft['nutrition'], basis: Draft['basis'] = 'per_100g'): Draft => ({ ingredientsText: 'x', basis, nutrition });
const yogurt = draft({ fat_g: '3', saturated_fat_g: '1,6', sugars_g: '5', salt_g: '0,1' });
const levels = (of: Draft) => ringValues(of).map(({ level }) => level);

describe('levels', () => {
  it('counts a value on the limit as low, and only more than the upper limit as high', () => {
    expect([levelOf('fat_g', 3, 'per_100g'), levelOf('fat_g', 3.01, 'per_100g'), levelOf('fat_g', 17.5, 'per_100g'), levelOf('fat_g', 17.6, 'per_100g')])
      .toEqual(['low', 'medium', 'medium', 'high']);
    expect(levels(yogurt)).toEqual(['low', 'medium', 'low', 'low']);
  });

  it('has its own limits for drinks', () => {
    expect(levels({ ...yogurt, basis: 'per_100ml' })).toEqual(['medium', 'medium', 'medium', 'low']);
  });

  it('leaves out what the label did not give, and what is no number', () => {
    expect(levels(draft({ fat_g: '', sugars_g: 'abc' }))).toEqual([null, null, null, null]);
  });

  it('takes salt from sodium when only that is printed', () => {
    expect(ringValues(draft({ sodium_g: '0,12' }))[3]).toEqual({ field: 'salt_g', amount: '0,3', level: 'low' });
  });
});

describe('shown numbers', () => {
  it('shortens a converted number and keeps a printed one', () => {
    expect(['0,0975', '6,0', '0,24', '0.30', '0,001'].map(shownAmount)).toEqual(['0,1', '6,0', '0,24', '0,30', '0,001']);
  });

  it('compares the raw number, and never shows one that contradicts the level', () => {
    expect(ringValues(draft({ salt_g: '0,304' }))[3]).toEqual({ field: 'salt_g', amount: '0,304', level: 'medium' });
  });
});

it('is never allowed beside "Uygun değil" or an open answer', () => {
  expect(ringAllowed(['UNVERIFIED', 'CAUTION', 'NO_ISSUE_FOUND'])).toBe(true);
  expect(ringAllowed(['NO_ISSUE_FOUND', 'NOT_SUITABLE'])).toBe(false);
  expect(ringAllowed(['NO_ISSUE_FOUND', null])).toBe(false);
  expect(ringAllowed([])).toBe(false);
});

describe('the card', () => {
  const show = async (of: Draft, more: object = {}) => {
    const onAdd = jest.fn();
    await render(<NutritionCard draft={of} ring="shown" absent={new Set()} onAdd={onAdd} {...more} />);
    return onAdd;
  };

  it('says how many are low, and explains the limits', async () => {
    await show(yogurt);
    expect(screen.getByLabelText('Besin halkası: 4 değerden 3 tanesi düşük')).toBeTruthy();
    expect(screen.getByLabelText('Doymuş yağ: 1,6 g, orta')).toBeTruthy();
    fireEvent.press(await screen.findByLabelText('Bu ne demek?'));
    expect(await screen.findByText('Şeker: 5 g ve altı düşük, 22,5 g üstü yüksek')).toBeTruthy();
  });

  it('shows the numbers without ring or judgement when somebody cannot have it, and when it is switched off', async () => {
    await show(yogurt, { ring: 'hidden' });
    expect(screen.queryByTestId('ring')).toBeNull();
    expect(screen.getByLabelText('Doymuş yağ: 1,6 g')).toBeTruthy();
    expect(screen.queryByText('düşük')).toBeNull();
    await screen.rerender(<NutritionCard draft={yogurt} ring="off" absent={new Set()} onAdd={jest.fn()} />);
    expect(screen.queryByTestId('ring')).toBeNull();
  });

  it('stays open with a missing value and offers to add it', async () => {
    const onAdd = await show(draft({ fat_g: '1', sugars_g: '2', salt_g: '0' }));
    expect(screen.getByText('?')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Doymuş yağ değerini ekle'));
    expect(onAdd).toHaveBeenCalledWith('saturated_fat_g');
  });

  it('does not ask again for a value that is not on the label', async () => {
    await show(draft({ fat_g: '1', sugars_g: '2', salt_g: '0' }), { absent: new Set(['saturated_fat_g']) });
    expect(screen.queryByLabelText('Doymuş yağ değerini ekle')).toBeNull();
  });
});
