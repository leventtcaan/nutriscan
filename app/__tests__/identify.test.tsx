import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import { ApiError } from '../src/api/errors';
import { createHttpClient } from '../src/api/http';
import type { AnalysisResponse, KnownProduct } from '../src/api/types';
import { connectPantry, getPantry, openProductFields } from '../src/features/pantry/pantry';
import { createPantry } from '../src/features/pantry/pantryStore';
import { answers, byBarcode, byFront, glance, openRecognised, sureOnFront } from '../src/features/products/identify';
import { connectCatalogue, loadCatalogue } from '../src/features/products/catalogueStore';
import { openFromTrip } from '../src/features/results/photo';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import { findForbidden } from '../src/i18n/forbidden';
import { t } from '../src/i18n';
import { getSession, resetSession, retake, startFromLabel, startFromRecord, submitText, updateSession } from '../src/state/session';
import { clearTrip, getTrip, rememberOpen } from '../src/state/trip';
import { memoryFiles } from './memoryPantryFiles';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

const record: KnownProduct = {
  barcode: '8690000000017', name: 'Kakaolu gofret', brand: 'Örnek', ingredients_text: 'Şeker, pirinç unu.',
  label: { seen_on: '2024-03-05', source: 'off-turkiye', url: 'https://example.org/product/8690000000017' },
};
const label = {
  photo: { uri: 'file:///a.jpg', width: 1, height: 1 }, lines: [], ingredientsText: 'İçindekiler: Şeker', nutrition: {},
  basis: 'per_100g' as const, complete: true,
};
const clean: AnalysisResponse = {
  request_id: 'r', versions: {} as AnalysisResponse['versions'], mentions: [], disclaimer: 'x',
  results: [{ condition_id: 'colyak', condition_name_tr: 'Çölyak', outcome: 'NO_ISSUE_FOUND', outcome_label_tr: 'Engel bulunmadı', reasons: [],
    coverage: { note_tr: '', active_rules: 1 } } as unknown as AnalysisResponse['results'][number]],
};
const client = (products: KnownProduct[] = []): ApiClient => ({
  findProducts: jest.fn().mockResolvedValue(products), createAnalysis: jest.fn().mockResolvedValue(clean),
  listConditions: jest.fn().mockResolvedValue({ versions: {}, conditions: [] }),
});

beforeEach(() => {
  connectPantry(createPantry(memoryFiles().api));
  resetSession();
  clearTrip();
});

describe('what a record holds', () => {
  const full: KnownProduct = {
    ...record, ingredients_text: 'Şeker, su,', from_photo: true, name_foods: 'gofret', pack_statements: ['Eser miktarda süt içerebilir.'],
    nutrition: { basis: 'per_100ml', sugars_g: 10.5, salt_g: 0 }, photo: 'data:image/jpeg;base64,AA',
  };

  it('asks with the list, the name, the warnings on the photos and the nutrition', () => {
    startFromRecord(full);
    expect(getSession()).toMatchObject({
      unread: true, pack: { picture: full.photo },
      draft: { ingredientsText: 'Şeker, su.\ngofret.\nEser miktarda süt içerebilir.', basis: 'per_100ml', nutrition: { sugars_g: '10,5', salt_g: '0' } },
    });
  });

  it('answers from the nutrition alone, and names no food for it', async () => {
    const bare = { ...full, ingredients_text: null, name_foods: null, pack_statements: [] };
    const [found] = await byFront('kakaolu', client([bare]));
    expect(found.found).toMatchObject({ in: 'record' });
    openRecognised(found);
    expect(getSession().draft).toMatchObject({ ingredientsText: '-', nutrition: { sugars_g: '10,5' } });
  });

  it('says the strongest warning in a glance, and nothing when there is none', async () => {
    updateSession({ selected: ['colyak'], people: [], personId: null });
    const [found] = await byFront('kakaolu', client([full]));
    expect(await glance(found, client())).toBeNull();
    const [clear] = clean.results;
    const warned = { ...clean, results: [{ ...clear, outcome: 'CAUTION' as const }, { ...clear, outcome: 'NOT_SUITABLE' as const }] };
    expect(await glance(found, { ...client(), createAnalysis: jest.fn().mockResolvedValue(warned) })).toMatchObject({ outcome: 'NOT_SUITABLE' });
    expect(await glance(found, { ...client(), createAnalysis: jest.fn().mockRejectedValue(new Error('x')) })).toBeNull();
  });
});

describe('with the list of names on the phone', () => {
  const catalogue = {
    products: [[record.barcode, 'Kakaolu gofret', 'Örnek'], ['8690000000024', 'Kakaolu gofret fındıklı bol sütlü', 'Örnek'], ['8690000000031', 'Tuzlu kraker', 'Örnek']],
    foods: [], attribution: {},
  };
  beforeEach(async () => {
    connectCatalogue(null);
    await loadCatalogue({ client: { getCatalogue: async () => catalogue } as never });
  });
  afterEach(() => connectCatalogue(null));

  it('knows the front without sending its words, and leaves half matches out beside a whole one', async () => {
    const api = client([record]);
    expect(sureOnFront('ÖRNEK\nKakaolu Gofret')).toMatchObject({ barcode: record.barcode, found: null });
    expect(await byFront('ÖRNEK\nKakaolu Gofret', api)).toMatchObject([{ barcode: record.barcode, found: { in: 'record' } }]);
    expect(jest.mocked(api.findProducts!).mock.calls).toEqual([[{ barcode: record.barcode }]]);
  });

  it('is not sure of half a name, and keeps the name without a connection', async () => {
    expect(sureOnFront('ÖRNEK\nfındıklı gofret')).toBeNull();
    const [first] = await byFront('ÖRNEK\nTuzlu kraker', { ...client(), findProducts: jest.fn().mockRejectedValue(new Error('x')) });
    expect(first).toMatchObject({ name: 'Tuzlu kraker', found: null });
  });
});

describe('byBarcode', () => {
  it('still knows the name from the list on the phone when the service cannot be reached', async () => {
    connectCatalogue(null);
    await loadCatalogue({ client: { getCatalogue: async () => ({ products: [['0076223000264', 'Kakaolu gofret', 'Örnek']], foods: [] }) } as never });
    const down = { ...client(), findProducts: jest.fn().mockRejectedValue(new Error('x')) };
    expect(await byBarcode('76223000264', down)).toMatchObject({ name: 'Kakaolu gofret', brand: 'Örnek', found: null });
    expect(await byBarcode('8690000000999', down)).toBeNull();
    connectCatalogue(null);
  });

  it('knows a kept product without asking anybody, whichever way the code is written', async () => {
    await getPantry().add({ name: 'Bizim gofret', shelf: 'buy', ingredientsText: 'Şeker', basis: 'per_100g', nutrition: {}, complete: true, barcode: '0076223000264' });
    const api = client([record]);
    expect(await byBarcode('076223000264', api)).toMatchObject({ name: 'Bizim gofret', found: { in: 'pantry' } });
    expect(api.findProducts).not.toHaveBeenCalled();
  });

  it('takes the corrected record of a product seen earlier today, and keeps the old one without a connection', async () => {
    startFromRecord(record);
    rememberOpen();
    const corrected = { ...record, shown_text: 'Pirinç unu.' };
    expect(await byBarcode(record.barcode, client([corrected]))).toMatchObject({ found: { in: 'record', record: corrected } });
    expect(await byBarcode(record.barcode, { ...client(), findProducts: jest.fn().mockRejectedValue(new Error('x')) })).toMatchObject({ found: { in: 'record', record } });

    openFromTrip(getTrip()[0], client([corrected]));
    await waitFor(() => expect(getSession().record).toEqual(corrected));
  });

  it('knows a product looked at today', async () => {
    startFromLabel({ ...label, pack: { barcode: record.barcode, name: null } });
    rememberOpen();
    expect(await byBarcode(record.barcode, client())).toMatchObject({ found: { in: 'trip' } });
  });

  it('else asks the product data, and says when only the name is known', async () => {
    expect(await byBarcode(record.barcode, client([record]))).toMatchObject({ name: 'Kakaolu gofret', found: { in: 'record' } });
    expect(await byBarcode(record.barcode, client([{ ...record, ingredients_text: null }]))).toMatchObject({ name: 'Kakaolu gofret', found: null });
    expect(await byBarcode(record.barcode, client())).toBeNull();
  });

  it('a service that is off or down only means nobody knows it', async () => {
    const down = { ...client(), findProducts: jest.fn().mockRejectedValue(new Error('x')) };
    expect(await byBarcode(record.barcode, down)).toBeNull();
    expect(await byFront('Kakaolu gofret', down)).toEqual([]);
    expect(await byBarcode(record.barcode, { ...client(), findProducts: undefined })).toBeNull();
  });
});

it('a record answers only when it holds a finding; what the user looked at always does', async () => {
  updateSession({ people: [{ id: 'p', name: 'Ali', color: '#2438B8', conditions: ['colyak'] }], personId: 'p', selected: ['colyak'] });
  const known = { barcode: record.barcode, name: null, brand: null, found: { in: 'record' as const, record } };
  expect(await answers(known, client())).toBe(false);
  const finding = { ...clean, results: clean.results.map((row) => ({ ...row, outcome: 'NOT_SUITABLE' as const })) };
  expect(await answers(known, { ...client(), createAnalysis: jest.fn().mockResolvedValue(finding) })).toBe(true);
  expect(await answers(known, { ...client(), createAnalysis: jest.fn().mockRejectedValue(new Error('x')) })).toBe(false);
  const strict = { ...client(), createAnalysis: jest.fn().mockResolvedValue(finding) };
  expect(await answers({ ...known, name: 'Glutensiz Yulaf Ezmesi' }, strict)).toBe(false);
  expect(await answers({ ...known, found: null }, client())).toBe(false);
  expect(await answers({ ...known, found: { in: 'trip', item: {} as never } }, client())).toBe(true);
});

describe('a recorded product', () => {
  it('never shows a positive result, and asks for the back of the pack', async () => {
    updateSession({ people: [{ id: 'p', name: 'Ali', color: '#2438B8', conditions: ['colyak'] }], personId: 'p', selected: ['colyak'] });
    openRecognised({ barcode: record.barcode, name: record.name, brand: record.brand, found: { in: 'record', record } });
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={client()} onNavigate={onNavigate} />);
    await waitFor(() => expect(screen.getByText('Doğrulanamadı')).toBeTruthy());
    expect(screen.queryByText('Engel bulunmadı')).toBeNull();
    // The source is always in sight; its date and licence are one tap away.
    await fireEvent.press(screen.getByRole('button', { name: t('record.from', { name: t('source.off') }) }));
    expect(screen.getByText(new RegExp(t('record.licence')))).toBeTruthy();
    expect(screen.queryByText(t('results.save'))).toBeNull();
    expect(screen.queryByText(t('reply.open'))).toBeNull();
    expect(screen.getByLabelText(t('results.newLabel'))).toBeTruthy();
    await act(async () => { fireEvent.press(screen.getByText(t('record.scan'))); });
    expect(onNavigate).toHaveBeenCalledWith({ screen: 'retake' });
  });

  it('gives its name to the label photographed next, and its text goes', () => {
    startFromRecord(record);
    rememberOpen();
    retake();
    startFromLabel(label);
    expect(getSession()).toMatchObject({ record: null, unread: false, pack: { barcode: record.barcode, name: record.name }, draft: { ingredientsText: label.ingredientsText } });
    expect(openProductFields()).toMatchObject({ barcode: record.barcode });
    rememberOpen();
    expect(getTrip()).toHaveLength(1);
  });

  it('keeps two products apart whose names say the same food', () => {
    for (const name of ['A fıstık ezmesi', 'B fıstık ezmesi', 'B fıstık ezmesi']) {
      startFromRecord({ ...record, barcode: '', name, ingredients_text: null, name_foods: 'fıstık ezmesi' });
      rememberOpen();
    }
    expect(getTrip().map(({ pack }) => pack?.name)).toEqual(['B fıstık ezmesi', 'A fıstık ezmesi']);
  });

  it('counts no additives for a product it knows by its name alone', async () => {
    const sugar = { id: 'm1', raw: 'gofret', kind: 'ingredient', parent_id: null, match: { concept_id: 'en:wafers', method: 'exact' } };
    const api = { ...client(), createAnalysis: jest.fn().mockResolvedValue({ ...clean, mentions: [sugar] }) };
    updateSession({ people: [{ id: 'p', name: 'Ali', color: '#2438B8', conditions: ['colyak'] }], personId: 'p', selected: ['colyak'] });
    for (const [ingredients_text, shown] of [['Gofret.', 1], [null, 0]] as const) {
      startFromRecord({ ...record, ingredients_text, name_foods: 'gofret' });
      const view = await render(<ResultsScreen client={api} onNavigate={jest.fn()} />);
      await waitFor(() => expect(screen.getByText('Doğrulanamadı')).toBeTruthy());
      expect(screen.queryAllByTestId('product-facts')).toHaveLength(shown);
      await view.unmount();
    }
  });

  it('another product takes neither its name nor its barcode', () => {
    startFromRecord(record);
    startFromLabel(label);
    expect(getSession().pack).toBeNull();
    expect(openProductFields()).not.toHaveProperty('barcode');
  });

  it('is no longer a record once the text was compared with the pack', () => {
    startFromRecord(record);
    submitText('Şeker, süt');
    expect(getSession()).toMatchObject({ record: null, unread: false });
  });
});

it('refuses an answer that does not match the contract', async () => {
  const answer = (body: unknown) => createHttpClient({
    baseUrl: 'https://x.test', fetchImpl: jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body, headers: { get: () => null } } as unknown as Response),
  }).findProducts!({ barcode: record.barcode });
  await expect(answer({ products: [record] })).resolves.toEqual([record]);
  await expect(answer({ products: [{ ...record, label: { ...record.label, seen_on: 'dün' } }] })).rejects.toMatchObject({ kind: 'invalid_response' });
});

it('uses no forbidden word', () => {
  for (const key of ['record.note', 'record.line', 'record.scan'] as const) expect(findForbidden(t(key, { date: 'Mart 2024' }))).toEqual([]);
});

describe('a product known by its name alone', () => {
  const named = { ...record, ingredients_text: null, name_foods: 'gofret' };
  beforeEach(() => updateSession({ people: [{ id: '1', name: 'Ben', color: '#FFD84A', conditions: ['colyak'] }], personId: '1', selected: ['colyak'] }));

  it('asks for the back of the pack, not for one number of a table nobody read', async () => {
    startFromRecord(named);
    await render(<ResultsScreen client={client()} onNavigate={jest.fn()} />);
    expect(await screen.findByRole('button', { name: t('record.scan') })).toBeTruthy();
    expect(screen.queryByTestId('nutrition')).toBeNull();
  });

  it('still names the source of the photo it shows', async () => {
    startFromRecord({ ...named, photo: 'https://x.test/p.jpg' });
    await render(<ResultsScreen client={client()} onNavigate={jest.fn()} />);
    await fireEvent.press(await screen.findByRole('button', { name: t('record.from', { name: t('source.off') }) }));
    expect(screen.getByText(new RegExp('CC BY-SA'))).toBeTruthy();
  });

  it('offers the camera, not an empty text, when the answer fails', async () => {
    startFromRecord(named);
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={{ ...client(), createAnalysis: jest.fn().mockRejectedValue(new ApiError('network', 'x')) }} onNavigate={onNavigate} />);
    await fireEvent.press(await screen.findByRole('button', { name: t('record.scan') }));
    expect(onNavigate).toHaveBeenCalledWith({ screen: 'retake' });
    expect(screen.queryByRole('button', { name: t('results.checkText') })).toBeNull();
  });
});
