import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import type { ApiClient } from '../src/api/client';
import type { AnalysisResponse, KnownProduct, ReadPack } from '../src/api/types';
import { connectPantry } from '../src/features/pantry/pantry';
import { createPantry } from '../src/features/pantry/pantryStore';
import { forgetSearches, lacksList, withList } from '../src/features/products/findList';
import type { Recognised } from '../src/features/products/identify';
import { isWater } from '../src/features/products/water';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import { findForbidden } from '../src/i18n/forbidden';
import { t } from '../src/i18n';
import { getSession, resetSession, startFromRecord, updateSession } from '../src/state/session';
import { changeSettings, DEFAULTS } from '../src/state/settings';
import { clearTrip, getTrip } from '../src/state/trip';
import { askWords } from '../src/features/results/wordStore';
import { memoryFiles } from './memoryPantryFiles';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

const listed: ReadPack = {
  barcode: null, name: 'Kakaolu gofret', brand: 'Örnek', ingredients_text: 'Şeker, süt tozu.', name_foods: 'gofret', pack_statements: ['Fındık içerebilir.'],
  label: { seen_on: '2026-12-29', source: 'web-arama', url: 'https://www.ornek.com/gofret' },
};
const named: KnownProduct = {
  ...listed, barcode: '8690000000017', ingredients_text: null, pack_statements: ['Soya içerebilir.'], nutrition: { basis: 'per_100g', sugars_g: 30 },
  label: { seen_on: '2024-03-05', source: 'off-turkiye', url: 'https://example.org' },
};
const product: Recognised = { barcode: named.barcode, name: named.name, brand: named.brand, picture: 'data:x', found: null };
const answer = (outcome: string): AnalysisResponse => ({
  request_id: 'r', versions: {} as AnalysisResponse['versions'], mentions: [], disclaimer: 'x',
  results: [{ condition_id: 'colyak', condition_name_tr: 'Çölyak', outcome, outcome_label_tr: 'x', reasons: [], coverage: { note_tr: '', active_rules: 1 } } as unknown as AnalysisResponse['results'][number]],
});
const client = (over: Partial<ApiClient> = {}): ApiClient => ({
  findProducts: jest.fn().mockResolvedValue([]), findList: jest.fn().mockResolvedValue(listed), createAnalysis: jest.fn().mockResolvedValue(answer('NO_ISSUE_FOUND')),
  listConditions: jest.fn().mockResolvedValue({ versions: {}, conditions: [] }), ...over,
});

beforeEach(() => {
  connectPantry(createPantry(memoryFiles().api));
  resetSession();
  clearTrip();
  forgetSearches();
});

it('asks nobody on the web once the language model is switched off, and still looks in our own list', async () => {
  changeSettings({ readUnknown: 'off' });
  const api = client();
  expect(await withList(product, api)).toBeNull();
  expect(api.findList).not.toHaveBeenCalled();
  await askWords(['laktalbumin'], { ...api, explainWords: api.findList } as never);
  expect(api.findList).not.toHaveBeenCalled();
  changeSettings({ readUnknown: 'no' });
  forgetSearches();
  expect(await withList(product, api)).not.toBeNull();
  changeSettings(DEFAULTS);
});

it('knows which product still needs its ingredients', () => {
  expect(lacksList(product)).toBe(true);
  expect(lacksList({ ...product, name: null })).toBe(false);
  expect(lacksList({ ...product, found: { in: 'record', record: named } })).toBe(true);
  expect(lacksList({ ...product, found: { in: 'record', record: { ...named, ingredients_text: 'Şeker' } } })).toBe(false);
});

describe('looking for the ingredients', () => {
  it('sends the name and the brand alone, and keeps what was known about the pack', async () => {
    const api = client({ findProducts: jest.fn().mockResolvedValue([named]) });
    const full = await withList(product, api);
    expect(jest.mocked(api.findList!).mock.calls).toEqual([[{ name: 'Kakaolu gofret', brand: 'Örnek' }]]);
    expect(full).toMatchObject({ picture: 'data:x', found: { in: 'record', record: {
      barcode: named.barcode, ingredients_text: 'Şeker, süt tozu.', photo: 'data:x', nutrition: named.nutrition, pack_statements: ['Soya içerebilir.', 'Fındık içerebilir.'], label: listed.label,
    } } });
  });

  it('searches nothing for a product whose ingredients are recorded', async () => {
    const api = client({ findProducts: jest.fn().mockResolvedValue([{ ...named, ingredients_text: 'Un.' }]) });
    expect(await withList(product, api)).toMatchObject({ found: { record: { ingredients_text: 'Un.' } } });
    expect(api.findList).not.toHaveBeenCalled();
  });

  it('asks once for one product, and again only after a failure', async () => {
    const api = client({ findList: jest.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(null) });
    expect(await Promise.all([withList(product, api), withList(product, api)])).toEqual([null, null]);
    expect(api.findList).toHaveBeenCalledTimes(1);
    expect(await withList(product, api)).toBeNull();
    expect(await withList(product, api)).toBeNull();
    expect(api.findList).toHaveBeenCalledTimes(2);
  });

  it('gives nothing where the service has no search', async () => {
    expect(await withList(product, client({ findList: undefined }))).toBeNull();
  });

  it('shares a pending search, retries a miss after a minute and keeps a hit', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(0);
    try {
      let finish!: (value: null) => void;
      const api = client({ findList: jest.fn().mockReturnValueOnce(new Promise((done) => { finish = done; })).mockResolvedValue(listed) });
      const first = withList(product, api);
      clock.mockReturnValue(70_000);
      expect(withList(product, api)).toBe(first);
      finish(null);
      await expect(first).resolves.toBeNull();
      clock.mockReturnValue(129_999);
      await expect(withList(product, api)).resolves.toBeNull();
      expect(api.findList).toHaveBeenCalledTimes(1);
      clock.mockReturnValue(130_000);
      const hit = await withList(product, api);
      expect(hit).toMatchObject({ found: { record: { ingredients_text: listed.ingredients_text } } });
      clock.mockReturnValue(200_000);
      await expect(withList(product, api)).resolves.toBe(hit);
      expect(api.findList).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('the open product', () => {
  beforeEach(() => updateSession({ people: [{ id: '1', name: 'Ben', color: '#FFD84A', conditions: ['colyak'] }], personId: '1', selected: ['colyak'] }));

  it('answers from the name, then again with the ingredients, as one product and with their address', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    let found: (pack: ReadPack) => void = () => {};
    const api = client({ findList: jest.fn().mockReturnValue(new Promise((done) => { found = done; })) });
    startFromRecord(named);
    await render(<ResultsScreen client={api} onNavigate={jest.fn()} />);
    expect(await screen.findByText(t('record.seeking'))).toBeTruthy();
    await act(async () => found(listed));
    const source = await screen.findByRole('button', { name: t('record.from', { name: 'ornek.com' }) });
    // The source is always in sight, how the list was read only once it is opened.
    expect(screen.queryByText(/yapay zek/iu)).toBeNull();
    await fireEvent.press(source);
    expect(screen.getByText(t('record.webNote'))).toBeTruthy();
    expect(jest.mocked(api.createAnalysis).mock.lastCall![0].ingredients_text).toContain('süt tozu');
    expect(getSession().unread).toBe(true);
    expect(screen.queryByText('Engel bulunmadı')).toBeNull();
    expect(getTrip()).toHaveLength(1);
    await fireEvent.press(screen.getByText(t('record.openSource')));
    expect(openURL).toHaveBeenCalledWith('https://www.ornek.com/gofret');
  });

  it('says what it said before when nothing was found', async () => {
    startFromRecord(named);
    await render(<ResultsScreen client={client({ findList: jest.fn().mockResolvedValue(null) })} onNavigate={jest.fn()} />);
    await waitFor(() => expect(screen.getByText(t('record.nameNote'))).toBeTruthy());
    // Nobody found a list, so nothing may claim that one was read.
    expect(screen.queryByText(/yapay zek/iu)).toBeNull();
    expect(screen.queryByTestId('ingredients')).toBeNull();
  });

  it('sends nobody to look for a list on a bottle of water', async () => {
    startFromRecord({ ...named, name: 'Örnek Su', ingredients_text: 'su', name_foods: null, pack_statements: [], nutrition: null, label: { ...listed.label, source: 'tgk-etiketleme-2017' } });
    await render(<ResultsScreen client={client({ createAnalysis: jest.fn().mockResolvedValue(answer('UNVERIFIED')) })} onNavigate={jest.fn()} />);
    await fireEvent.press(await screen.findByRole('button', { name: t('record.from', { name: t('source.law') }) }));
    expect(screen.getByText(t('record.waterNote'))).toBeTruthy();
    expect(screen.queryByText(t('record.scan'))).toBeNull();
    expect(screen.queryByTestId('nutrition')).toBeNull();
    expect(screen.getByText(t('open.water'))).toBeTruthy();
    expect(screen.queryByText('Engel bulunmadı')).toBeNull();
    expect(isWater({ ingredients_text: 'Doğal Kaynak Suyu.' })).toBe(true);
    expect(isWater({ ingredients_text: 'Su, şeker' })).toBe(false);
    expect(isWater({ ingredients_text: null })).toBe(false);
  });
});

it('uses no forbidden word', () => {
  for (const key of ['record.webNote', 'record.waterNote', 'record.waterLine', 'record.seeking'] as const) expect(findForbidden(t(key))).toEqual([]);
});
