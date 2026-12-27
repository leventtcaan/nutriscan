import { fireEvent, render, screen } from '@testing-library/react-native';
import { pressKey, ValueScreen } from '../src/features/review/ValueScreen';
import { t } from '../src/i18n';
import { getSession, resetSession, setNutrient } from '../src/state/session';

beforeEach(() => resetSession());

async function type(value: string) {
  for (const key of value) await fireEvent.press(screen.getByLabelText(key === ',' ? t('value.comma') : key));
}
const done = () => fireEvent.press(screen.getByRole('button', { name: t('value.done') }));

describe('ValueScreen (Eksik sayı)', () => {
  it('stores what was typed, with the chosen measure', async () => {
    const onDone = jest.fn();
    await render(<ValueScreen field="salt_g" onDone={onDone} onBack={jest.fn()} />);
    expect(screen.getByRole('header', { name: '100 gramda kaç gram tuz?' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: t('value.basis.per_100ml') }));
    await type('0,3');
    await done();
    expect(getSession().draft).toMatchObject({ basis: 'per_100ml', nutrition: { salt_g: '0,3' } });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('refuses nothing and more than 100, and says why', async () => {
    const onDone = jest.fn();
    await render(<ValueScreen field="sugars_g" onDone={onDone} onBack={jest.fn()} />);
    await done();
    expect(screen.getByText(t('value.empty'))).toBeTruthy();
    await type('101');
    expect(screen.queryByText(t('value.empty'))).toBeNull();
    await done();
    expect(screen.getByText(t('value.tooLarge', { max: 100 }))).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    expect(getSession().draft.nutrition).toEqual({});
  });

  it('"not on the label" invents no number', async () => {
    const onDone = jest.fn();
    await render(<ValueScreen field="sugars_g" onDone={onDone} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: t('value.absent') }));
    expect(getSession().draft.nutrition).toEqual({});
    expect(getSession().absent.has('sugars_g')).toBe(true);
    expect(onDone).toHaveBeenCalled();
  });

  it('takes sodium as sodium when the label prints that', async () => {
    await render(<ValueScreen field="salt_g" onDone={jest.fn()} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Etikette sodyum yazıyor' }));
    expect(screen.getByRole('header', { name: '100 gramda kaç gram sodyum?' })).toBeTruthy();
    await type('0,4');
    await done();
    expect(getSession().draft.nutrition).toEqual({ sodium_g: '0,4' });
  });

  it('"not on the label" also takes away sodium that was given in place of salt', async () => {
    setNutrient('sodium_g', '0,4', 'per_100g');
    await render(<ValueScreen field="salt_g" onDone={jest.fn()} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: t('value.absent') }));
    expect(getSession().draft.nutrition).toEqual({});
    expect(getSession().absent.has('salt_g')).toBe(true);
  });

  it('fills in a number read from the table, and counts it only after "Tamam"', async () => {
    const onPhoto = jest.fn();
    await render(<ValueScreen field="salt_g" read={{ value: '1,2', basis: 'per_100ml' }} onPhoto={onPhoto} onDone={jest.fn()} onBack={jest.fn()} />);
    expect(screen.getByText(t('value.read'))).toBeTruthy();
    expect(getSession().draft.nutrition).toEqual({});
    await fireEvent.press(screen.getByRole('button', { name: t('value.photo') }));
    expect(onPhoto).toHaveBeenCalled();
    await done();
    expect(getSession().draft).toMatchObject({ basis: 'per_100ml', nutrition: { salt_g: '1,2' } });
  });

  it('opens on the value given before, so a typo can be corrected', async () => {
    setNutrient('sugars_g', '48', 'per_100g');
    await render(<ValueScreen field="sugars_g" onDone={jest.fn()} onBack={jest.fn()} />);
    expect(screen.getByLabelText(t('value.current', { value: '48' }))).toBeTruthy();
  });

  it('warns before a changed measure drops the other value', async () => {
    setNutrient('sugars_g', '4', 'per_100g');
    await render(<ValueScreen field="salt_g" onDone={jest.fn()} onBack={jest.fn()} />);
    expect(screen.queryByText(t('value.dropsOthers'))).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: t('value.basis.per_100ml') }));
    expect(screen.getByText(t('value.dropsOthers'))).toBeTruthy();
  });

  it.each([['', ',', '0,'], ['0', '5', '5'], ['0,', '3', '0,3'], ['1,2', ',', '1,2'], ['1234', '5', '1234'], ['12', '<', '1']] as const)(
    'pad: %p then %p gives %p', (before, key, after) => { expect(pressKey(before, key)).toBe(after); },
  );
});
