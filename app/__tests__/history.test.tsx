import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import type { ApiClient } from '../src/api/client';
import { ApiError } from '../src/api/errors';
import type { AnalysisResponse } from '../src/api/types';
import { CompareScreen } from '../src/features/compare/CompareScreen';
import { compareRows } from '../src/features/compare/compare';
import { daysAgo, periodOf } from '../src/features/history/history';
import { HistoryScreen } from '../src/features/history/HistoryScreen';
import { HomeScreen } from '../src/features/home/HomeScreen';
import { ringValues } from '../src/features/nutrition/ring';
import { evaluator } from '../src/features/pantry/evaluations';
import { connectPantry, getPantry } from '../src/features/pantry/pantry';
import { createPantry, type NewProduct } from '../src/features/pantry/pantryStore';
import { ProductScreen } from '../src/features/pantry/ProductScreen';
import { t } from '../src/i18n';
import { getSession, resetSession, startFromRecord, startManual, submitText, updateSession } from '../src/state/session';
import { changeSettings, DEFAULTS, getSettings } from '../src/state/settings';
import { clearTrip, getTrip, rememberOpen } from '../src/state/trip';
import { memoryFiles } from './memoryPantryFiles';

const no = jest.fn();
const people = [
  { id: '1', name: 'Ben', color: '#FFD84A', conditions: ['colyak'] },
  { id: '2', name: 'Babam', color: '#F2A58E', conditions: ['diyabet'] },
];
/** "gluten" does not suit Ben; everything else is without a finding. */
const client = {
  listConditions: jest.fn().mockResolvedValue({ conditions: [] }),
  createAnalysis: jest.fn(async ({ ingredients_text }: { ingredients_text: string }) => ({
    request_id: 'r', versions: {}, mentions: [], disclaimer: 'x',
    results: ['colyak', 'diyabet'].map((condition_id) => ({
      condition_id, condition_name_tr: condition_id, outcome_label_tr: '', reasons: [], coverage: { note_tr: '', active_rules: 1 },
      outcome: condition_id === 'colyak' && ingredients_text.includes('gluten') ? 'NOT_SUITABLE' : 'UNVERIFIED',
    })),
  }) as unknown as AnalysisResponse),
} as unknown as ApiClient;
const low = { fat_g: '1', saturated_fat_g: '0,5', sugars_g: '2', salt_g: '0,1' };
const base: NewProduct = { name: 'Pirinç patlağı', shelf: 'seen', ingredientsText: 'Pirinç', basis: 'per_100g', nutrition: low, complete: true };
const day = 86_400_000;
let clock = Date.now();

const history = (props: object = {}) => (
  <HistoryScreen client={client} onScan={no} onType={no} onOpen={no} onOpenTrip={no} onSection={no} onSend={no} onCompare={no} {...props} />
);
const names = () => screen.queryAllByTestId(/^(trip|pantry)-item$/).map(({ props }) => props.accessibilityLabel.split('.')[0]);
const look = (text: string) => {
  startManual();
  submitText(text);
  rememberOpen();
};

beforeEach(() => {
  jest.clearAllMocks();
  resetSession();
  clearTrip();
  evaluator.forget();
  changeSettings(DEFAULTS);
  clock = Date.now();
  connectPantry(createPantry(memoryFiles().api, () => clock));
  updateSession({ people, personId: '1', personName: 'Ben', selected: ['colyak'] });
});
afterEach(() => jest.restoreAllMocks());

it('counts days by the calendar', () => {
  const midnight = new Date(2026, 11, 29).getTime();
  expect(daysAgo(midnight - 600_000, midnight + 600_000)).toBe(1);
  expect([0, 1, 3, 6, 7].map((days) => periodOf(midnight - days * day, midnight + 1))).toEqual(['today', 'yesterday', 'week', 'week', 'older']);
});

describe('"Geçmiş"', () => {
  it('groups by day, finds by name and by ingredient, and says when nothing fits', async () => {
    clock = Date.now() - 20 * day;
    await getPantry().add({ ...base, name: 'Eski kraker', ingredientsText: 'Mısır' });
    clock = Date.now();
    await getPantry().add(base);
    await render(history());
    expect(await screen.findByRole('header', { name: t('history.today') })).toBeTruthy();
    expect(screen.getByRole('header', { name: t('history.older') })).toBeTruthy();
    const search = screen.getByLabelText(t('history.search'));
    await fireEvent.changeText(search, 'MISIR');
    expect(names()).toEqual(['Eski kraker']);
    await fireEvent.changeText(search, 'yok böyle');
    expect(screen.getByText(t('history.noMatch'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('history.showAll') }));
    expect(names()).toHaveLength(2);
  });

  it('filters by outcome and by good values, and never calls a warned product good', async () => {
    await getPantry().add(base);
    await getPantry().add({ ...base, name: 'Bisküvi', ingredientsText: 'gluten' });
    await getPantry().add({ ...base, name: 'Yarım', nutrition: { sugars_g: '1' } });
    await render(history());
    await fireEvent.press(await screen.findByRole('button', { name: t('history.filter.NOT_SUITABLE') }));
    await waitFor(() => expect(names()).toEqual(['Bisküvi']));
    await fireEvent.press(screen.getByRole('button', { name: t('history.filter.good') }));
    await waitFor(() => expect(names()).toEqual(['Pirinç patlağı']));
  });

  it('does not call a product without an answer a product that does not fit', async () => {
    await getPantry().add({ ...base, name: 'Bisküvi', ingredientsText: 'gluten' });
    const createAnalysis = jest.fn(client.createAnalysis).mockRejectedValue(new ApiError('http', 'x', { status: 422 }));
    await render(history({ filter: 'NOT_SUITABLE', client: { ...client, createAnalysis } }));
    expect(await screen.findByText(t('history.unanswered', { count: 1 }))).toBeTruthy();
    expect(screen.queryByText(t('history.noMatch'))).toBeNull();
    createAnalysis.mockImplementation(client.createAnalysis);
    await fireEvent.press(screen.getByRole('button', { name: t('common.retry') }));
    await waitFor(() => expect(names()).toEqual(['Bisküvi']));
    expect(screen.queryByText(t('history.unanswered', { count: 1 }))).toBeNull();
  });

  it('shows the filter another page asked for right after "Hepsi"', async () => {
    await getPantry().add(base);
    await render(history({ filter: 'UNVERIFIED' }));
    const chips = await screen.findAllByRole('button', { name: /^(Hepsi|Favoriler|Doğrulanamadı)$/ });
    expect(chips.map(({ props }) => props.accessibilityLabel)).toEqual(['Hepsi', 'Doğrulanamadı', 'Favoriler']);
    expect(chips[1].props.accessibilityState).toMatchObject({ selected: true });
  });

  it('draws no ring beside a warning for anyone at home, also when the list is filtered to somebody else', async () => {
    await getPantry().add({ ...base, name: 'Bisküvi', ingredientsText: 'gluten' });
    await render(history());
    await screen.findByRole('button', { name: /^Bisküvi.*Ben için uygun değil/ });
    expect(screen.queryByTestId('ring')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Babam' }));
    expect(screen.queryByTestId('ring')).toBeNull();
  });

  it('puts a heart on a product and takes it away again, wherever it is kept', async () => {
    await getPantry().add(base);
    look('Yulaf');
    await render(history());
    for (const name of ['Pirinç patlağı', 'Yulaf']) {
      await fireEvent.press(await screen.findByRole('button', { name: t('history.favourite', { name }) }));
      expect(await screen.findByRole('button', { name: t('history.unfavourite', { name }) })).toBeTruthy();
    }
    expect(getPantry().get().products[0].shelf).toBe('buy');
    expect(getTrip()[0].favourite).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: t('history.unfavourite', { name: 'Pirinç patlağı' }) }));
    await waitFor(() => expect(getPantry().get().products[0].shelf).toBe('seen'));
  });

  it('deletes only after a confirmation', async () => {
    look('Yulaf');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(history());
    await fireEvent.press(await screen.findByRole('button', { name: t('history.deleteLabel', { name: 'Yulaf' }) }));
    expect(getTrip()).toHaveLength(1);
    await act(async () => { alert.mock.lastCall![2]!.find(({ text }) => text === t('history.delete'))!.onPress!(); });
    expect(getTrip()).toHaveLength(0);
  });

  it('calls a photographed label by the right spelling of what is in it, once that is known', async () => {
    look('Sütlüi Çikolata, fındık');
    const mention = (id: string, raw: string, alias: string) => ({ id, raw, normalized: raw, kind: 'ingredient', parent_id: null, match: { method: 'fuzzy', concept_id: id, matched_alias: alias } });
    const createAnalysis = jest.fn(async () => ({ ...await client.createAnalysis({ ingredients_text: '' } as never), mentions: [mention('m1', 'Sütlüi Çikolata', 'sütlü çikolata'), mention('m2', 'fındık', 'fındık')] }));
    await render(history({ client: { ...client, createAnalysis } }));
    await waitFor(() => expect(names()).toEqual(['Sütlü çikolata, Fındık']));
  });

  it('does not speak of a label for a product known by its name alone', async () => {
    startFromRecord({ barcode: '1', name: 'Creamy Peanut Butter', brand: null, ingredients_text: null, name_foods: 'fıstık ezmesi', label: { seen_on: '2026-12-29', source: 'x', url: null } } as never);
    rememberOpen();
    await render(history());
    expect(await screen.findByLabelText(/Adından belli değil/)).toBeTruthy();
    expect(screen.queryByLabelText(new RegExp(t('pantry.nothingFound')))).toBeNull();
  });

  it('leads to the camera when there is nothing to compare with', async () => {
    const { id } = await getPantry().add(base);
    const onScan = jest.fn();
    await render(history({ compareWith: id, onScan }));
    await fireEvent.press(await screen.findByRole('button', { name: t('compare.scan') }));
    expect(onScan).toHaveBeenCalled();
  });

  it('starts a comparison with the product another page sent', async () => {
    const { id } = await getPantry().add(base);
    const other = await getPantry().add({ ...base, name: 'Kraker' });
    const onCompare = jest.fn();
    await render(history({ compareWith: id, onCompare }));
    await screen.findByText(t('compare.pick'));
    await fireEvent.press((await screen.findAllByTestId('pantry-item')).find(({ props }) => props.accessibilityLabel.startsWith('Kraker'))!);
    await fireEvent.press(screen.getByRole('button', { name: t('compare.show') }));
    expect(onCompare).toHaveBeenCalledWith(id, other.id);
  });
});

describe('the page of a kept product', () => {
  const page = (id: string, onResult = no) => <ProductScreen id={id} client={client} onBack={no} onResult={onResult} onLookAgain={no} />;

  it('has everyone\'s answer on it, and a row opens the result on that person', async () => {
    const { id } = await getPantry().add({ ...base, ingredientsText: 'gluten' });
    const onResult = jest.fn();
    await render(page(id, onResult));
    await screen.findByRole('button', { name: /^Ben\. Uygun değil/ });
    await fireEvent.press(screen.getByRole('button', { name: /^Babam\. Doğrulanamadı/ }));
    expect(getSession().personId).toBe('2');
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ id }));
  });

  it('draws the ring only once everyone has an answer, and never beside a warning', async () => {
    const good = await getPantry().add(base);
    const warned = await getPantry().add({ ...base, name: 'Bisküvi', ingredientsText: 'gluten' });
    let answer!: () => void;
    const ask = jest.mocked(client.createAnalysis);
    const real = ask.getMockImplementation()!;
    ask.mockImplementationOnce(async (request) => {
      await new Promise<void>((done) => { answer = done; });
      return real(request);
    });
    const view = await render(page(good.id));
    expect(screen.getByTestId('nutrition')).toBeTruthy();
    expect(screen.queryByTestId('ring')).toBeNull();
    await act(async () => answer());
    expect(await screen.findByTestId('ring')).toBeTruthy();
    await view.unmount();

    await render(page(warned.id));
    expect(await screen.findByRole('button', { name: /Uygun değil/ })).toBeTruthy();
    expect(screen.getByTestId('nutrition')).toBeTruthy();
    expect(screen.queryByTestId('ring')).toBeNull();
  });
});

describe('the counter on the home page', () => {
  it('waits for the answers before it says that there is none', async () => {
    await getPantry().add(base);
    let answer!: () => void;
    const ask = jest.mocked(client.createAnalysis);
    const real = ask.getMockImplementation()!;
    ask.mockImplementationOnce(async (request) => {
      await new Promise<void>((done) => { answer = done; });
      return real(request);
    });
    await render(<HomeScreen client={client} onScan={no} onType={no} onOpen={no} onOpenTrip={no} onSection={no} onHistory={no} />);
    const card = (text: string) => screen.findByRole('button', { name: `${t('history.filter.good')}. ${text}` });
    expect(await card(t('pantry.pending'))).toBeTruthy();
    expect(screen.queryByText(t('home.goodNone'))).toBeNull();
    await act(async () => answer());
    expect(await card(t('history.count', { count: 1 }))).toBeTruthy();
  });
});

describe('the question about the history', () => {
  const home = <HomeScreen client={client} onScan={no} onType={no} onOpen={no} onOpenTrip={no} onSection={no} onHistory={no} />;

  it('waits for the first product, and is asked once', async () => {
    const view = await render(home);
    expect(screen.queryByTestId('history-question')).toBeNull();
    await act(async () => look('Yulaf'));
    await fireEvent.press(await screen.findByRole('button', { name: t('history.keep') }));
    expect(getSettings().history).toBe('keep');
    expect(screen.queryByTestId('history-question')).toBeNull();
    await view.unmount();
    await render(home);
    expect(screen.queryByTestId('history-question')).toBeNull();
  });
});

describe('comparing', () => {
  it('names the lower side only when both numbers are known and measured alike', () => {
    const values = (nutrition: object) => ringValues({ basis: 'per_100g', nutrition });
    const rows = (alike: boolean) => compareRows(values({ fat_g: '1', sugars_g: '10', salt_g: '1' }), values({ fat_g: '2', sugars_g: '9,5', salt_g: '1,0' }), alike).map(({ less }) => less);
    expect(rows(true)).toEqual(['first', null, 'second', null]);
    expect(rows(false)).toEqual([null, null, null, null]);
  });

  it('puts a warning before any number', async () => {
    const good = await getPantry().add({ ...base, nutrition: { fat_g: '20' } });
    const warned = await getPantry().add({ ...base, name: 'Bisküvi', ingredientsText: 'gluten' });
    await render(<CompareScreen client={client} first={good.id} second={warned.id} onOpen={no} onBack={no} />);
    expect(await screen.findByRole('header', { name: t('compare.refused', { name: 'Bisküvi' }) })).toBeTruthy();
    expect(screen.queryByText(/daha düşük/)).toBeNull();
  });

  it('does not set a drink against a food', async () => {
    const food = await getPantry().add(base);
    const drink = await getPantry().add({ ...base, name: 'Ayran', basis: 'per_100ml', nutrition: { sugars_g: '1' } });
    await render(<CompareScreen client={client} first={food.id} second={drink.id} onOpen={no} onBack={no} />);
    expect(await screen.findByRole('header', { name: t('compare.unlike') })).toBeTruthy();
  });
});
