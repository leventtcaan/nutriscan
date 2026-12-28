import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView } from 'react-native';
import History from '../app/history';
import List from '../app/list';
import Word from '../app/notebook/[word]';
import StoredProduct from '../app/pantry/[id]';
import Results from '../app/results';
import Save from '../app/save';
import { api } from '../src/api';
import fixture from '../src/api/mock/conditions.json';
import { evaluator } from '../src/features/pantry/evaluations';
import { connectPantry, getPantry } from '../src/features/pantry/pantry';
import { createPantry, type NewProduct } from '../src/features/pantry/pantryStore';
import { t } from '../src/i18n';
import { resetSession, startManual, submitText, updateSession } from '../src/state/session';
import { clearTrip } from '../src/state/trip';
import { memoryFiles } from './memoryPantryFiles';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), dismissTo: jest.fn(), back: jest.fn(), canGoBack: jest.fn() },
  useLocalSearchParams: jest.fn(),
  Stack: { Screen: () => null },
}));
jest.mock('../src/navigation', () => ({ useIsFocused: () => true }));
jest.mock('../src/api', () => ({
  api: jest.requireActual<typeof import('../src/api/mock')>('../src/api/mock').createMockClient({ delayMs: 0, mode: 'reviewed' }),
}));

const people = [
  { id: '1', name: 'Elif', color: '#FFD84A', conditions: ['colyak'] },
  { id: '2', name: 'Annem', color: '#F2A58E', conditions: ['diyabet', 'laktoz_intoleransi'] },
];
const product: NewProduct = {
  name: 'Bisküvi', shelf: 'buy', ingredientsText: 'Buğday unu, şeker', basis: 'per_100g', nutrition: {}, complete: true,
};

beforeEach(() => {
  jest.clearAllMocks();
  resetSession();
  clearTrip();
  evaluator.forget();
  connectPantry(createPantry(memoryFiles().api));
  updateSession({ people, personId: '1', personName: 'Elif', selected: people[0].conditions, catalog: fixture.conditions });
});
afterEach(() => jest.restoreAllMocks());

it.each(['Vazgeç', 'Yeni ürün olarak koy', 'Değiştir'])('protects a rescanned pantry record when the user chooses %s', async (choice) => {
  const original = await getPantry().add(product);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: original.id });
  const detail = await render(<StoredProduct />);
  await fireEvent.press(screen.getByRole('button', { name: t('product.again') }));
  expect(router.push).toHaveBeenCalledWith('/scan');
  await detail.unmount();

  // The next reading belongs to another package.
  startManual();
  submitText('Pirinç unu');
  const results = await render(<Results />);
  await fireEvent.press(await screen.findByRole('button', { name: t('results.updateNamed', { name: original.name }) }));
  expect(alert).toHaveBeenCalledWith('Bisküvi kaydı bu etiketle değişsin mi?', t('save.replaceBody'),
    expect.arrayContaining(['Vazgeç', 'Yeni ürün olarak koy', 'Değiştir'].map((text) => expect.objectContaining({ text }))));
  expect(getPantry().get().products).toEqual([original]);
  await act(async () => { alert.mock.lastCall![2]!.find(({ text }) => text === choice)!.onPress?.(); });

  if (choice === 'Değiştir') {
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    expect(getPantry().get().products).toEqual([expect.objectContaining({ id: original.id, name: original.name, ingredientsText: 'Pirinç unu' })]);
  } else {
    expect(getPantry().get().products).toEqual([original]);
    expect(router.dismissTo).not.toHaveBeenCalled();
    if (choice === 'Yeni ürün olarak koy') {
      const destination = jest.mocked(router.push).mock.lastCall![0];
      expect(destination).toEqual({ pathname: '/save', params: { keepSeparateFrom: original.id } });
      jest.mocked(useLocalSearchParams).mockReturnValue({ keepSeparateFrom: original.id });
      await results.unmount();
      await render(<Save />);
      // Choosing to keep it separate still works when the new label carries the same name.
      await fireEvent.changeText(screen.getByLabelText(t('save.nameLabel')), original.name);
      await fireEvent.press(screen.getByRole('button', { name: 'Almıyoruz' }));
      await waitFor(() => expect(getPantry().get().products).toHaveLength(2));
      expect(getPantry().get().products[1]).toEqual(original);
      expect(getPantry().get().products[0]).toMatchObject({ ingredientsText: 'Pirinç unu', shelf: 'avoid' });
    }
  }
});

it('uses the chosen Dolap filter in the list and lets Hepimiz open the choice', async () => {
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  await getPantry().add(product);
  const home = await render(<History />);
  await fireEvent.press(screen.getByRole('button', { name: 'Annem' }));
  await fireEvent.press(screen.getByRole('button', { name: t('list.screen') }));
  const destination = jest.mocked(router.push).mock.lastCall![0];
  expect(destination).toEqual({ pathname: '/list', params: { person: '2' } });
  await fireEvent.press(screen.getByRole('button', { name: 'Hepimiz' }));
  await fireEvent.press(screen.getByRole('button', { name: t('list.screen') }));
  expect(router.push).toHaveBeenLastCalledWith('/list');
  jest.mocked(useLocalSearchParams).mockReturnValue({ person: '2' });
  await home.unmount();
  await render(<List />);
  expect(screen.getByRole('button', { name: 'Annem' })).toHaveProp('accessibilityState', { selected: true });
  expect(screen.getByText('Annem için alışveriş')).toBeTruthy();
});

it('goes back to the notebook word and goes home if the product was opened directly', async () => {
  const original = await getPantry().add(product);
  jest.mocked(useLocalSearchParams).mockReturnValue({ word: 'en:wheat-flour', condition: 'colyak' });
  const word = await render(<Word />);
  await fireEvent.press(await screen.findByRole('button', { name: original.name }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/pantry/[id]', params: { id: original.id } });
  await word.unmount();
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: original.id });
  jest.mocked(router.canGoBack).mockReturnValueOnce(true).mockReturnValueOnce(false);
  await render(<StoredProduct />);
  await fireEvent.press(screen.getByRole('button', { name: 'Geri' }));
  expect(router.back).toHaveBeenCalledTimes(1);
  expect(router.dismissTo).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Geri' }));
  expect(router.dismissTo).toHaveBeenCalledWith('/');
});

it('opens a pantry of 60 products, scrolls to the last product and opens a sendable list', async () => {
  updateSession({ people: [people[0]] });
  const last = await getPantry().add({ ...product, name: 'Son ürün' });
  for (let index = 1; index < 60; index += 1) {
    await getPantry().add({ ...product, name: `Ürün ${index}` });
  }
  jest.spyOn(api, 'createAnalysis').mockImplementation(() => new Promise(() => {}));
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  const home = await render(<History />);
  expect(screen.getByRole('header', { name: t('section.history') })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Ürün 59\./ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Son ürün\./ })).toBeNull();

  const scroll = screen.UNSAFE_getByType(ScrollView);
  const layout = { width: 375, height: 667 };
  await fireEvent(scroll, 'layout', { nativeEvent: { layout } });
  await fireEvent(scroll, 'contentSizeChange', 375, 4400);
  await fireEvent.scroll(scroll, {
    nativeEvent: { contentOffset: { x: 0, y: 3733 }, contentSize: { width: 375, height: 4400 }, layoutMeasurement: layout },
  });
  // The list draws in batches, which takes more than the usual second on a busy computer.
  const end = await screen.findByRole('button', { name: /^Son ürün\./ }, { timeout: 15000 });
  await fireEvent.press(end);
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/pantry/[id]', params: { id: last.id } });

  await fireEvent.press(screen.getByRole('button', { name: t('list.screen') }));
  expect(router.push).toHaveBeenLastCalledWith('/list');
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  await home.unmount();
  await render(<List />);
  expect(screen.getByText('60 ürün cevap bekliyor.')).toBeTruthy();
  expect(screen.getByText('Son ürün')).toBeTruthy();
  expect(screen.getByRole('button', { name: t('list.send'), disabled: false })).toBeTruthy();
});
