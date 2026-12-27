import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, StyleSheet } from 'react-native';
import { createMockClient } from '../src/api/mock';
import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import { connectPantry, getPantry, updateStored } from '../src/features/pantry/pantry';
import { PantryScreen } from '../src/features/pantry/PantryScreen';
import { createPantry, type NewProduct } from '../src/features/pantry/pantryStore';
import { ProductScreen } from '../src/features/pantry/ProductScreen';
import { SaveScreen } from '../src/features/pantry/SaveScreen';
import { openStored } from '../src/features/results/photo';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import type { ScannedLabel } from '../src/features/scan/types';
import { t } from '../src/i18n';
import {
  confirmReading, getSession, replaceStored, resetSession, setNutrient, startFromLabel, startManual, submitText, updateSession,
} from '../src/state/session';
import { memoryFiles } from './memoryPantryFiles';
import { clearTrip } from '../src/state/trip';

const day = 86_400_000;
const label: ScannedLabel = {
  photo: { uri: 'file:///cache/scan.jpg', width: 10, height: 20 }, lines: [], ingredientsText: 'Buğday unu,\nşeker',
  nutrition: { sugars_g: '48', salt_g: '0,3' }, basis: 'per_100g', complete: true,
};
const product: NewProduct = {
  name: 'Kakaolu gofret', shelf: 'buy', ingredientsText: 'Buğday unu, şeker', basis: 'per_100g', nutrition: { sugars_g: '48' }, complete: true,
};
const client = () => createMockClient({ delayMs: 0, mode: 'reviewed' });
let clock = Date.now();
let memory = memoryFiles();

beforeEach(() => {
  resetSession();
  clearTrip();
  clock = Date.now();
  memory = memoryFiles();
  connectPantry(createPantry(memory.api, () => clock));
  updateSession({ selected: reviewedFixture.results.map((result) => result.condition_id) });
});
afterEach(() => jest.restoreAllMocks());

const pantryProps = () => ({ client: client(), onScan: jest.fn(), onType: jest.fn(), onOpen: jest.fn(), onOpenTrip: jest.fn(), onSection: jest.fn(), onSend: jest.fn() });

describe('Dolap', () => {
  it('waits for its first product and offers both ways to add one', async () => {
    const props = pantryProps();
    await render(<PantryScreen {...props} />);
    expect(await screen.findByText(t('pantry.emptyTitle'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('pantry.first') }));
    await fireEvent.press(screen.getByRole('button', { name: t('pantry.scan') }));
    expect(props.onScan).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByRole('button', { name: t('home.type') }));
    expect(props.onType).toHaveBeenCalled();
  });

  it('shows two shelves, never a result, and says when a label is old', async () => {
    clock = Date.now() - 95 * day;
    await getPantry().add({ ...product, name: 'Yoğurt' });
    clock = Date.now();
    await getPantry().add(product);
    await getPantry().add({ ...product, name: 'Kuruyemiş', shelf: 'avoid' });
    const props = pantryProps();
    await render(<PantryScreen {...props} />);
    expect(await screen.findAllByTestId('pantry-item')).toHaveLength(3);
    expect(screen.getByRole('header', { name: 'Alıyoruz' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Almıyoruz' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Yoğurt. Alıyoruz. Etikete 3 ay önce bakıldı.' })).toBeTruthy();
    expect(screen.queryByText(/Uygun değil|Dikkat|Engel bulunmadı|Doğrulanamadı/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Kakaolu gofret. Alıyoruz.' }));
    expect(props.onOpen).toHaveBeenCalledWith(getPantry().get().products.find(({ name }) => name === 'Kakaolu gofret')!.id);
    for (const button of screen.getAllByRole('button')) {
      expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(44);
    }
  });

  it('stays usable when the list cannot be opened', async () => {
    memory.files.set('pantry.json', '{"version":2,"products":[]}');
    const props = pantryProps();
    await render(<PantryScreen {...props} />);
    expect(await screen.findByText(t('pantry.loadError'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('pantry.scan') }));
    expect(props.onScan).toHaveBeenCalled();
  });
});

describe('"Hangi rafa?"', () => {
  it('needs a name, then keeps the open product with only confirmed numbers and a copy of the photo', async () => {
    startFromLabel({ ...label, complete: false });
    confirmReading('sugars_g');
    const onSaved = jest.fn();
    await render(<SaveScreen onSaved={onSaved} onCancel={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Almıyoruz' }));
    expect(screen.getByText(t('save.empty'))).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText(t('save.nameLabel')), '  Bisküvi ');
    await fireEvent.press(screen.getByRole('button', { name: 'Almıyoruz' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const [saved] = getPantry().get().products;
    expect(saved).toMatchObject({
      name: 'Bisküvi', shelf: 'avoid', ingredientsText: label.ingredientsText, nutrition: { sugars_g: '48' }, complete: false,
    });
    expect(memory.files.get(saved.photo!)).toBe('copy of file:///cache/scan.jpg');
  });

  it('cannot be left halfway, and does not navigate once it is gone', async () => {
    startFromLabel(label);
    let copied!: () => void;
    memory.api.savePhoto = () => new Promise((resolve) => { copied = resolve; });
    const onSaved = jest.fn();
    const onSaving = jest.fn();
    const view = await render(<SaveScreen onSaved={onSaved} onSaving={onSaving} onCancel={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText(t('save.nameLabel')), 'Bisküvi');
    await fireEvent.press(screen.getByRole('button', { name: 'Alıyoruz' }));
    await waitFor(() => expect(onSaving).toHaveBeenLastCalledWith(true));
    expect(screen.getByRole('button', { name: t('save.cancel') }).props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText(t('save.saving'))).toBeTruthy();
    await view.unmount();
    await act(async () => { copied(); });
    await waitFor(() => expect(getPantry().get().products).toHaveLength(1));
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('says so when it could not be kept', async () => {
    startFromLabel(label);
    memory.control.failAt = 1;
    const onSaved = jest.fn();
    await render(<SaveScreen onSaved={onSaved} onCancel={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText(t('save.nameLabel')), 'Bisküvi');
    await fireEvent.press(screen.getByRole('button', { name: 'Alıyoruz' }));
    expect(await screen.findByText(t('save.error'))).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe('a product in "Dolap"', () => {
  const props = () => ({ onBack: jest.fn(), onResult: jest.fn(), onLookAgain: jest.fn() });

  it('opens the result, moves shelves and leaves only after a confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { id } = await getPantry().add(product);
    const handlers = props();
    await render(<ProductScreen id={id} {...handlers} />);
    await fireEvent.press(screen.getByRole('button', { name: t('product.result') }));
    expect(handlers.onResult).toHaveBeenCalledWith(expect.objectContaining({ id }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Almıyoruz' }));
    await waitFor(() => expect(getPantry().get().products[0].shelf).toBe('avoid'));

    await fireEvent.press(screen.getByRole('button', { name: t('product.remove') }));
    expect(getPantry().get().products).toHaveLength(1);
    const buttons = alert.mock.lastCall![2]!;
    await act(async () => { buttons.find(({ style }) => style === 'destructive')!.onPress!(); });
    await waitFor(() => expect(handlers.onBack).toHaveBeenCalled());
    expect(getPantry().get().products).toHaveLength(0);
  });

  it('puts looking at the label again first once it is two months old', async () => {
    clock = Date.now() - 61 * day;
    const { id } = await getPantry().add(product);
    const handlers = props();
    await render(<ProductScreen id={id} {...handlers} />);
    expect(screen.getByText(t('product.old', { count: 2 }))).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button').find(({ props: p }) => p.accessibilityLabel === t('product.again'))!);
    expect(handlers.onLookAgain).toHaveBeenCalledWith(id);
  });
});

describe('a stored product on the result screen', () => {
  it('asks the service again with the stored text and numbers', async () => {
    const stored = await getPantry().add(product);
    openStored(stored);
    const api = client();
    const ask = jest.spyOn(api, 'createAnalysis');
    await render(<ResultsScreen client={api} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({
      ingredients_text: product.ingredientsText, nutrition: { basis: 'per_100g', sugars_g: 48 },
    }));
    // Nothing changed, so there is nothing to keep.
    expect(screen.queryByRole('button', { name: t('results.save') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('results.updateStored') })).toBeNull();
  });

  it('kept with unread lines, it still never reads as "Engel bulunmadı"', async () => {
    openStored(await getPantry().add({ ...product, complete: false }));
    await render(<ResultsScreen client={client()} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.getByText(t('unread.title'))).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/Engel bulunmadı/);
  });

  it('offers to update after a change, and to keep a new product', async () => {
    const onNavigate = jest.fn();
    openStored(await getPantry().add(product));
    setNutrient('salt_g', '0,3', 'per_100g');
    const first = await render(<ResultsScreen client={client()} onNavigate={onNavigate} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Kakaolu gofret kaydını güncelle' }));
    expect(onNavigate).toHaveBeenLastCalledWith({ screen: 'update' });
    await first.unmount();

    replaceStored(null);
    updateSession({ selected: ['diyabet'] });
    startManual();
    submitText('Süt');
    await render(<ResultsScreen client={client()} onNavigate={onNavigate} />);
    await fireEvent.press(await screen.findByRole('button', { name: t('results.save') }));
    expect(onNavigate).toHaveBeenLastCalledWith({ screen: 'save' });
  });

  it('says on the result itself that the label is old', async () => {
    clock = Date.now() - 95 * day;
    openStored(await getPantry().add(product));
    await render(<ResultsScreen client={client()} onNavigate={jest.fn()} />);
    expect(await screen.findByText(t('product.old', { count: 3 }))).toBeTruthy();
  });

  it('a correction keeps the date; a new look at the label renews it and the photo', async () => {
    clock = Date.now() - 90 * day;
    const { id, checkedAt } = await getPantry().add({ ...product, photoUri: 'file:///cache/old.jpg' });
    openStored(getPantry().get().products[0]);
    setNutrient('salt_g', '0,3', 'per_100g');
    await updateStored();
    expect(getPantry().get().products[0]).toMatchObject({ id, checkedAt, nutrition: { sugars_g: '48', salt_g: '0,3' } });

    replaceStored(id);
    startFromLabel(label);
    expect(getSession().stored).toEqual({ id, opened: false });
    await updateStored();
    const [updated] = getPantry().get().products;
    expect(updated).toMatchObject({ id, name: product.name, shelf: 'buy', ingredientsText: label.ingredientsText, nutrition: {} });
    expect(updated.checkedAt).toBeGreaterThan(checkedAt);
    expect(memory.files.get(updated.photo!)).toBe('copy of file:///cache/scan.jpg');
  });

  it('a new text typed by hand drops the photo of the old label', async () => {
    const { id } = await getPantry().add({ ...product, photoUri: 'file:///cache/old.jpg' });
    replaceStored(id);
    startManual();
    submitText('Pirinç unu');
    await updateStored();
    expect(getPantry().get().products[0]).toMatchObject({ id, ingredientsText: 'Pirinç unu', photo: null });
    expect([...memory.files.keys()]).toEqual(['pantry.json']);
  });
});
