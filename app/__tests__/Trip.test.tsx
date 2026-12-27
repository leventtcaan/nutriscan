import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import RootLayout from '../app/_layout';
import Home from '../app/index';
import StoredProduct from '../app/pantry/[id]';
import Results from '../app/results';
import Review from '../app/review';
import Save from '../app/save';
import { forgetPhoto } from '../modules/label-ocr';
import { api } from '../src/api';
import { getPantry } from '../src/features/pantry/pantry';
import { setScan } from '../src/features/scan/scanStore';
import { t } from '../src/i18n';
import { INFORMATION_KEY, NAMES_KEY, PROFILE_KEY } from '../src/state/profileStorage';
import { getSession, resetSession } from '../src/state/session';
import { clearTrip, getTrip } from '../src/state/trip';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));
jest.mock('expo-file-system', () => ({
  File: jest.fn(() => ({ exists: true })),
  Paths: { document: '/documents' },
}));
jest.mock('../src/features/pantry/deviceFiles', () => ({ deviceFiles: jest.requireActual('./memoryPantryFiles').memoryFiles().api }));
jest.mock('../modules/label-ocr', () => ({ canReadLabels: true, forgetPhoto: jest.fn(), cancelReading: jest.fn() }));
jest.mock('../src/api', () => ({ api: jest.requireActual('../src/api/mock').createMockClient({ delayMs: 0, mode: 'reviewed' }) }));

const routes = { _layout: RootLayout, index: Home, results: Results, review: Review, save: Save, 'pantry/[id]': StoredProduct, scan: () => null };

/** What the camera screen does when a photo was read. */
async function scan(name: string, text = `${name} unu, şeker`, complete = true) {
  const { router } = jest.requireActual('expo-router');
  await act(async () => {
    setScan({ kind: 'label', label: {
      photo: { uri: `file:///cache/${name}.jpg`, width: 10, height: 20 }, lines: [], ingredientsText: text, nutrition: {}, basis: 'per_100g', complete,
    } });
    router.replace('/results');
  });
  await screen.findAllByTestId(/result-card/);
}
async function press(name: string) {
  await fireEvent.press(await screen.findByRole('button', { name, disabled: false }));
}
const texts = () => getTrip().map(({ draft }) => draft.ingredientsText);
const forgotten = () => jest.mocked(forgetPhoto).mock.calls.map(([uri]) => uri);

beforeEach(() => {
  jest.clearAllMocks();
  resetSession();
  clearTrip();
  const values = new Map([[INFORMATION_KEY, '1'], [PROFILE_KEY, JSON.stringify(['colyak'])], [NAMES_KEY, '{}']]);
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => values.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { values.set(key, value); });
});

async function start() {
  await renderRouter(routes, { initialUrl: '/' });
  await screen.findByRole('header', { name: t('pantry.title') });
}

describe('several products in one shopping trip', () => {
  it('keeps every scanned product with its photo when the next one is scanned', async () => {
    await start();
    await scan('a');
    for (const name of ['b', 'c', 'd', 'e', 'f']) {
      await press(t('results.newLabel'));
      await scan(name);
    }
    expect(texts().map((text) => text[0]).join('')).toBe('fedcba');
    expect(forgotten()).toEqual([]);

    await press(t('results.close'));
    expect(await screen.findAllByTestId('trip-item')).toHaveLength(6);
    // One question per product: the shelf uses the answers the result screen already had.
    const ask = jest.spyOn(api, 'createAnalysis');
    await fireEvent.press(screen.getAllByTestId('trip-item')[5]);
    await screen.findAllByTestId('result-card');
    expect(getSession().label?.photo.uri).toBe('file:///cache/a.jpg');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(texts()).toHaveLength(6);
  });

  it('puts one of them into "Dolap" and leaves the others', async () => {
    await start();
    await scan('a');
    await press(t('results.newLabel'));
    await scan('b');
    await press(t('results.close'));
    await fireEvent.press((await screen.findAllByTestId('trip-item'))[1]);
    await fireEvent.press(await screen.findByRole('button', { name: /^Dolaba/ }));
    await fireEvent.changeText(await screen.findByLabelText(t('save.nameLabel')), 'Bisküvi');
    await press(t('pantry.avoid'));
    await waitFor(() => expect(getPantry().get().products.map(({ name }) => name)).toEqual(['Bisküvi']));
    expect(getPantry().get().products[0].ingredientsText).toContain('a unu');
    expect(texts()).toEqual(['b unu, şeker']);
  });

  it('gives a corrected product and a second photo of the same pack their old place', async () => {
    await start();
    await scan('a', 'a unu', false);
    await press(t('unread.retake'));
    await scan('a2', 'a unu, süt');
    expect(texts()).toEqual(['a unu, süt']);
    expect(forgotten()).toContain('file:///cache/a.jpg');
    await press(t('results.newLabel'));
    await scan('b');
    expect(texts()).toEqual(['b unu, şeker', 'a unu, süt']);
  });

  it('keeps a product whose answer never came', async () => {
    await start();
    jest.spyOn(api, 'createAnalysis').mockRejectedValueOnce(new Error('offline'));
    const { router } = jest.requireActual('expo-router');
    await act(async () => {
      setScan({ kind: 'label', label: { photo: { uri: 'file:///x.jpg', width: 1, height: 1 }, lines: [], ingredientsText: 'mısır', nutrition: {}, basis: 'per_100g', complete: true } });
      router.replace('/results');
    });
    await waitFor(() => expect(texts()).toEqual(['mısır']));
  });
});
