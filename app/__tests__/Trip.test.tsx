import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { render } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Alert } from 'react-native';
import RootLayout from '../app/_layout';
import Home from '../app/index';
import Family from '../app/family';
import History from '../app/history';
import StoredProduct from '../app/pantry/[id]';
import Results from '../app/results';
import Review from '../app/review';
import Save from '../app/save';
import { forgetPhoto } from '../modules/label-ocr';
import { api } from '../src/api';
import type { ApiClient } from '../src/api/client';
import { getPantry } from '../src/features/pantry/pantry';
import { openFromTrip } from '../src/features/results/photo';
import { askWords, forgetWords, meaningOf } from '../src/features/results/wordStore';
import { setScan } from '../src/features/scan/scanStore';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { t } from '../src/i18n';
import { LocalPreferencesProvider } from '../src/state/localPreferences';
import { INFORMATION_KEY, NAMES_KEY, PROFILE_KEY } from '../src/state/profileStorage';
import { getSession, resetSession } from '../src/state/session';
import { changeSettings, DEFAULTS } from '../src/state/settings';
import { clearLooked, clearTrip, connectTrip, dropYesterday, eraseTrip, getTrip, loadTrip, rememberOpen, setTripFavourite, tripStored } from '../src/state/trip';
import { startFromLabel } from '../src/state/session';
import { memoryFiles } from './memoryPantryFiles';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));
jest.mock('../src/features/pantry/deviceFiles', () => {
  const { memoryFiles } = jest.requireActual('./memoryPantryFiles');
  return { deviceFiles: memoryFiles().api, tripFiles: memoryFiles().api };
});
jest.mock('expo-file-system', () => ({
  File: jest.fn(() => ({ exists: true })),
  Paths: { document: '/documents' },
}));
jest.mock('../modules/label-ocr', () => ({ canReadLabels: true, forgetPhoto: jest.fn(), cancelReading: jest.fn() }));
jest.mock('../src/api', () => ({ api: jest.requireActual('../src/api/mock').createMockClient({ delayMs: 0, mode: 'reviewed' }) }));

const routes = { _layout: RootLayout, index: Home, history: History, family: Family, results: Results, review: Review, save: Save, 'pantry/[id]': StoredProduct, scan: () => null };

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

beforeEach(async () => {
  jest.clearAllMocks();
  resetSession();
  clearTrip();
  await getPantry().erase();
  const values = new Map([[INFORMATION_KEY, '1'], [PROFILE_KEY, JSON.stringify(['colyak'])], [NAMES_KEY, '{}']]);
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => values.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { values.set(key, value); });
});

async function start() {
  await renderRouter(routes, { initialUrl: '/' });
  await screen.findByRole('header', { name: 'NutriScan' });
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
    expect(await screen.findAllByTestId('trip-item')).toHaveLength(3);
    await press(t('home.all'));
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
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^(${t('results.save')}|${t('results.saveUnsuitable')})$`) }));
    await fireEvent.changeText(await screen.findByLabelText(t('save.nameLabel')), 'Bisküvi');
    await press(t('pantry.avoid'));
    await waitFor(() => expect(getPantry().get().products.map(({ name }) => name)).toEqual(['Bisküvi']));
    expect(getPantry().get().products[0].ingredientsText).toContain('a unu');
    expect(texts()).toEqual(['b unu, şeker']);
  });

  it('gives a corrected product and a second photo of the same pack their old place', async () => {
    await start();
    await scan('a', 'a unu', false);
    await press(t('results.details'));
    await press(t('unread.retake'));
    await scan('a2', 'a unu, süt');
    expect(texts()).toEqual(['a unu, süt']);
    expect(forgotten()).toContain('file:///cache/a.jpg');
    await press(t('results.newLabel'));
    await scan('b');
    expect(texts()).toEqual(['b unu, şeker', 'a unu, süt']);
  });

  it('keeps a new look at a stored product until the user replaces it', async () => {
    await start();
    const product = await getPantry().add({ name: 'Kraker', shelf: 'buy', ingredientsText: 'mısır', basis: 'per_100g', nutrition: {}, complete: true });
    const { router } = jest.requireActual('expo-router');
    await act(async () => { router.push({ pathname: '/pantry/[id]', params: { id: product.id } }); });
    await press(t('product.again'));
    await scan('k', 'buğday unu');
    await press(t('results.close'));
    // Back on the page of the product it started from.
    await press(t('common.back'));
    expect(getPantry().get().products[0].ingredientsText).toBe('mısır');
    await fireEvent.press(await screen.findByTestId('trip-item'));
    const alert = jest.spyOn(Alert, 'alert');
    await press(t('results.updateNamed', { name: 'Kraker' }));
    await act(async () => { alert.mock.lastCall![2]!.find(({ text }) => text === t('save.replace'))!.onPress!(); });
    await waitFor(() => expect(getPantry().get().products.map(({ ingredientsText }) => ingredientsText)).toEqual(['buğday unu']));
    await waitFor(() => expect(texts()).toEqual([]));
  });

  it('puts a new look back as a product of its own when its record was deleted meanwhile', async () => {
    await start();
    const product = await getPantry().add({ name: 'Kraker', shelf: 'buy', ingredientsText: 'mısır', basis: 'per_100g', nutrition: {}, complete: true });
    const { router } = jest.requireActual('expo-router');
    await act(async () => { router.push({ pathname: '/pantry/[id]', params: { id: product.id } }); });
    await press(t('product.again'));
    await scan('k', 'buğday unu');
    await act(async () => { await getPantry().remove(product.id); });
    await press(t('results.updateNamed', { name: 'Kraker' }));
    await press(t('pantry.avoid'));
    await waitFor(() => expect(getPantry().get().products.map(({ ingredientsText }) => ingredientsText)).toEqual(['buğday unu']));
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

describe('until midnight', () => {
  const noon = new Date(2026, 11, 27, 12).getTime();
  let time = noon;
  let memory = memoryFiles();
  /** What happens to memory when the phone closes the app. */
  async function restart() {
    await tripStored();
    connectTrip(null);
    clearTrip();
    await tripStored();
    resetSession();
    connectTrip(memory.api, { clock: () => time });
    await loadTrip();
  }
  const look = (name: string, barcode?: string) => {
    startFromLabel({ photo: { uri: `file:///cache/${name}.jpg`, width: 10, height: 20 }, lines: [], ingredientsText: name, nutrition: { salt_g: '1' }, basis: 'per_100g', complete: false, pack: barcode === undefined ? undefined : { name, barcode } });
    rememberOpen();
  };
  beforeEach(() => {
    changeSettings(DEFAULTS);
    time = noon;
    memory = memoryFiles();
    connectTrip(memory.api, { clock: () => time });
  });

  it('brings the products back with their photos after the phone closed the app', async () => {
    look('a');
    look('b');
    await restart();
    expect(texts()).toEqual(['b', 'a']);
    expect(getTrip()[1]).toMatchObject({ unread: true, label: { nutrition: { salt_g: '1' } } });
    expect(memory.files.get(getTrip()[1].label!.photo.uri.split('/').pop()!)).toBe('copy of file:///cache/a.jpg');
    // And once more: a restored product must survive the next restart too.
    look('c');
    await restart();
    expect(texts()).toEqual(['c', 'b', 'a']);
  });

  it('leaves nothing on the phone the next day, whether the app was closed or open', async () => {
    look('a');
    await tripStored();
    time = noon + 13 * 3_600_000;
    await restart();
    expect(texts()).toEqual([]);
    await tripStored();
    expect(memory.files.size).toBe(0);

    look('b');
    time += 24 * 3_600_000;
    dropYesterday();
    await tripStored();
    expect(texts()).toEqual([]);
    expect(memory.files.size).toBe(0);
  });

  it('keeps favourites past midnight, and everything once the user says so', async () => {
    look('a');
    look('b');
    setTripFavourite(getTrip()[1].id, true);
    await tripStored();
    time = noon + 24 * 3_600_000;
    await restart();
    expect(texts()).toEqual(['a']);
    expect(getTrip()[0]).toMatchObject({ favourite: true, label: { nutrition: { salt_g: '1' } } });

    changeSettings({ history: 'keep' });
    look('c');
    time += 40 * 24 * 3_600_000;
    await restart();
    expect(texts()).toEqual(['c', 'a']);

    // Switched off again, only the favourite outlives its day; without the heart it goes too.
    changeSettings({ history: 'night' });
    dropYesterday();
    expect(texts()).toEqual(['a']);
    setTripFavourite(getTrip()[0].id, false);
    expect(texts()).toEqual(['a']);
    dropYesterday();
    expect(texts()).toEqual([]);
  });

  it('never drops a favourite to make room, and clearing the history leaves it', async () => {
    look('a');
    setTripFavourite(getTrip()[0].id, true);
    for (let index = 0; index < 35; index += 1) look(`x${index}`);
    expect(texts()).toHaveLength(31);
    expect(texts()).toContain('a');
    clearLooked();
    expect(texts()).toEqual(['a']);
  });

  it('a second look at the same label moves it to today and keeps the heart', async () => {
    changeSettings({ history: 'keep' });
    look('a');
    setTripFavourite(getTrip()[0].id, true);
    time = noon + 3 * 24 * 3_600_000;
    look('a');
    expect(getTrip()).toHaveLength(1);
    expect(getTrip()[0]).toMatchObject({ at: time, favourite: true });
  });

  it.each([['8690000000024', 2], ['8690000000017', 1], ['', 1], [undefined, 1]] as const)(
    'with barcode %p, keeps %i history entries for the same name and ingredients', async (barcode, count) => {
      look('a', '8690000000017');
      look('a', barcode);
      expect(getTrip()).toHaveLength(count);
      await tripStored();
    },
  );

  it('keeps the recovered copy when its replacement cannot be written', async () => {
    look('a');
    await tripStored();
    const original = memory.files.get('trip.json')!;
    memory.files.set('trip.next.json', original);
    memory.files.delete('trip.json');
    const write = memory.api.write;
    memory.api.write = (name) => { write(name, '{'); throw new Error('full'); };
    await restart();
    await tripStored();
    expect(texts()).toEqual(['a']);
    expect(memory.files.get('trip.next.json')).toBe(original);
    memory.api.write = write;
    await restart();
    await tripStored();
    expect(texts()).toEqual(['a']);
    expect(memory.files.has('trip.json')).toBe(true);
  });

  it('"Her şeyi sil" also deletes a list it cannot read, and says when it could not delete', async () => {
    memory.files.set('trip.json', '{').set('old.jpg', 'x');
    await loadTrip();
    await eraseTrip();
    expect(memory.files.size).toBe(0);
    look('a');
    await tripStored();
    memory.api.clear = () => { throw new Error('locked'); };
    await expect(eraseTrip()).rejects.toThrow('locked');
  });

  it.each([1, 2, 3, 4])('keeps the earlier products when the app is stopped at step %i of a write', async (step) => {
    look('a');
    await tripStored();
    memory.control.failAt = memory.control.changes + step;
    look('b');
    await tripStored();
    memory.control.failAt = Infinity;
    await restart();
    expect(texts()).toContain('a');
  });

  it('starts empty on a damaged file and keeps working', async () => {
    memory.files.set('trip.json', '{');
    await restart();
    expect(texts()).toEqual([]);
    look('a');
    await restart();
    expect(texts()).toEqual(['a']);
  });
});

describe('erasing words from settings', () => {
  const word = { word: 'gellan', known: true };
  const explain = (explainWords: ApiClient['explainWords']) => ({ ...api, explainWords });
  const no = () => {};

  async function erase() {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      await render(<LocalPreferencesProvider><SettingsScreen onBack={no} onGuide={no} onSources={no} onPrivacy={no} onTour={no} onAbout={no} /></LocalPreferencesProvider>);
      await press(t('settings.delete'));
      const confirm = alert.mock.lastCall?.[2]?.find(({ style }) => style === 'destructive');
      expect(confirm).toBeDefined();
      await act(async () => { confirm!.onPress?.(); });
    } finally {
      alert.mockRestore();
    }
  }

  beforeEach(forgetWords);
  afterEach(forgetWords);

  it('clears a cached explanation', async () => {
    await askWords([word.word], explain(async () => [word]));
    expect(meaningOf(word.word)).toEqual(word);
    await erase();
    expect(meaningOf(word.word)).toBeUndefined();
  });

  it('does not cache a reply to an explanation requested before erasing', async () => {
    let reply!: (rows: typeof word[]) => void;
    const pending = askWords([word.word], explain(() => new Promise((done) => { reply = done; })));
    await erase();
    reply([word]);
    await pending;
    expect(meaningOf(word.word)).toBeUndefined();
  });
});

describe('closing a result', () => {
  const path = () => (screen as unknown as { getPathname: () => string }).getPathname();
  const close = () => press(t('results.close'));

  it('leads back to the page it was opened from', async () => {
    const { router } = jest.requireActual('expo-router');
    await start();
    await scan('a');
    await close();
    expect(path()).toBe('/');
    await act(async () => { router.push('/history'); });
    await act(async () => { openFromTrip(getTrip()[0]); router.push('/results'); });
    await screen.findAllByTestId(/result-card/);
    await close();
    expect(path()).toBe('/history');
  });

  it('never shows the camera or the typed text again', async () => {
    const { router } = jest.requireActual('expo-router');
    await start();
    await act(async () => { router.push('/history'); });
    await act(async () => { router.push('/scan'); });
    await scan('a');
    await close();
    expect(path()).toBe('/history');
    await act(async () => { router.dismissTo('/'); });
    await press(t('home.type'));
    await fireEvent.changeText(await screen.findByLabelText(t('text.label')), 'Buğday unu.');
    await press(t('text.submit'));
    await screen.findAllByTestId(/result-card/);
    await close();
    expect(path()).toBe('/');
  });

  it('goes back from the family page to the result it was opened from', async () => {
    const { router } = jest.requireActual('expo-router');
    await start();
    await scan('a');
    await act(async () => { router.push('/family'); });
    // Saving a person or a guest comes back with a plain address.
    await act(async () => { router.push('/history'); });
    await act(async () => { router.dismissTo('/family'); });
    expect(await screen.findByRole('button', { name: t('common.back') })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: t('section.home') })).toBeNull();
    await press(t('common.back'));
    expect(path()).toBe('/results');
  });
});
