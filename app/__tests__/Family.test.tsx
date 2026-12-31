import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Alert } from 'react-native';
import type { ApiClient } from '../src/api/client';
import { ApiError } from '../src/api/errors';
import { createMockClient } from '../src/api/mock';
import conditions from '../src/api/mock/conditions.json';
import reviewed from '../src/api/mock/analysis-reviewed.json';
import type { AnalysisResponse } from '../src/api/types';
import { FamilyScreen } from '../src/features/family/FamilyScreen';
import { PersonScreen } from '../src/features/family/PersonScreen';
import { createEvaluator, evaluator, worstFor } from '../src/features/pantry/evaluations';
import { connectPantry, getPantry } from '../src/features/pantry/pantry';
import { HistoryScreen } from '../src/features/history/HistoryScreen';
import { createPantry, type NewProduct, type Product } from '../src/features/pantry/pantryStore';
import { WhoScreen } from '../src/features/profile/WhoScreen';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import { t } from '../src/i18n';
import { addPerson, choosePerson, loadPeople, PERSON_COLORS, showPerson } from '../src/state/people';
import { deviceStorage, secureProfileStorage } from '../src/state/profileStorage';
import { getSession, setNutrient, resetSession, startManual, submitText, updateSession } from '../src/state/session';
import { memoryFiles } from './memoryPantryFiles';
import { clearTrip, rememberOpen } from '../src/state/trip';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));

const values = new Map<string, string>();
const product: NewProduct = {
  name: 'Bisküvi', shelf: 'buy', ingredientsText: 'Buğday unu, şeker', basis: 'per_100g', nutrition: { sugars_g: '48' }, complete: true,
};
const client = () => createMockClient({ delayMs: 0, mode: 'reviewed' });

async function family() {
  await choosePerson('Elif');
  await secureProfileStorage.save(['colyak']);
  await loadPeople();
  await addPerson('Annem');
  await secureProfileStorage.save(['diyabet', 'laktoz_intoleransi']);
  await loadPeople();
  updateSession({ catalog: conditions.conditions });
}

beforeEach(() => {
  values.clear();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => values.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { values.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => { values.delete(key); });
  resetSession();
  clearTrip();
  evaluator.forget();
  connectPantry(createPantry(memoryFiles().api));
});
afterEach(() => jest.restoreAllMocks());

describe('the result for everyone', () => {
  it('asks once for the whole family and switches people without asking again', async () => {
    await family();
    startManual();
    submitText('Buğday unu, şeker');
    const api = client();
    const ask = jest.spyOn(api, 'createAnalysis');
    await render(<ResultsScreen client={api} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0].conditions).toEqual(['colyak', 'diyabet', 'laktoz_intoleransi']);
    expect(JSON.stringify(ask.mock.calls)).not.toMatch(/Elif|Annem/);
    // Annem was looked at last, but this product says most about Elif: it opens on Elif, with only those conditions.
    expect(screen.getAllByTestId('result-card')).toHaveLength(1);
    const said = () => screen.getAllByTestId('result-card').map(({ props }) => props.accessibilityLabel).join(' ');
    expect(said()).toMatch(/Uygun değil/);

    await fireEvent.press(screen.getByRole('button', { name: /^Annem, / }));
    expect(screen.getAllByTestId('result-card')).toHaveLength(2);
    expect(said()).not.toMatch(/Uygun değil/);
    expect(ask).toHaveBeenCalledTimes(1);
    await waitFor(async () => expect((await deviceStorage.loadPeople()).activeId).toBe(getSession().people[1].id));

    // A number typed for Annem asks again, and leaves her on the screen.
    await act(async () => { setNutrient('sugars_g', '3', 'per_100g'); });
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    await screen.findAllByTestId('result-card');
    expect(getSession().personName).toBe('Annem');
  });

  it('switching never loses someone who has no condition yet', async () => {
    await family();
    await addPerson('Babam');
    showPerson(getSession().people[0]);
    submitText('Buğday unu');
    await render(<ResultsScreen client={client()} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    await fireEvent.press(screen.getByRole('button', { name: 'Annem, Dikkat' }));
    expect(getSession().people.map(({ name }) => name)).toEqual(['Elif', 'Annem', 'Babam']);
    expect(screen.getAllByTestId('person-result')).toHaveLength(2);
    // ...and never lets the result look as if it held for him too.
    expect(screen.getByRole('button', { name: t('results.unfinished', { names: 'Babam' }) })).toBeTruthy();
    expect(screen.getAllByTestId('result-card')[0].props.accessibilityLabel).toMatch(/^Annem\. /);
  });

  it('drops a retired condition for whoever has it, says so and answers for the rest', async () => {
    await family();
    submitText('Buğday unu');
    const api = client();
    const real = api.createAnalysis;
    api.createAnalysis = jest.fn((body) => (body.conditions.includes('laktoz_intoleransi')
      ? Promise.reject(new ApiError('http', 'x', { status: 422 })) : real(body)));
    api.listConditions = async () => ({
      versions: {}, conditions: conditions.conditions.filter(({ condition_id }) => condition_id !== 'laktoz_intoleransi'),
    } as never);
    await render(<ResultsScreen client={api} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.getByText('Annem: Laktoz artık desteklenmiyor, seçimden çıkarıldı.')).toBeTruthy();
    expect(getSession().people.map((person) => person.conditions)).toEqual([['colyak'], ['diyabet']]);
    expect(api.createAnalysis).toHaveBeenCalledTimes(2);
  });

  it('a 422 that is not about a retired condition stays an error', async () => {
    await family();
    submitText('Buğday unu');
    const api = { ...client(), createAnalysis: jest.fn().mockRejectedValue(new ApiError('http', 'x', { status: 422 })) };
    await render(<ResultsScreen client={api} onNavigate={jest.fn()} />);
    expect(await screen.findByText(t('errors.invalidRequest'))).toBeTruthy();
    expect(api.createAnalysis).toHaveBeenCalledTimes(1);
  });

  it('shows no strip for one person', async () => {
    await choosePerson('Elif');
    updateSession({ selected: ['colyak'] });
    submitText('Buğday unu');
    await render(<ResultsScreen client={client()} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.queryByTestId('person-result')).toBeNull();
  });
});

describe('Dolap for a family', () => {
  const props = (api: ApiClient) => ({ client: api, onScan: jest.fn(), onType: jest.fn(), onOpen: jest.fn(), onOpenTrip: jest.fn(), onSection: jest.fn(), onSend: jest.fn(), onCompare: jest.fn() });

  it('marks who a product does not suit, then one person\'s own result', async () => {
    await family();
    await getPantry().add(product);
    const api = client();
    const ask = jest.spyOn(api, 'createAnalysis');
    await render(<HistoryScreen {...props(api)} />);
    expect(await screen.findByRole('button', { name: /^Bisküvi\. Favoriler\. Elif için uygun değil\. \S/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Annem' }));
    expect(screen.getByRole('button', { name: /^Bisküvi\. Favoriler\. Annem için Dikkat\. \S/ })).toBeTruthy();
    expect(getSession().personName).toBe('Annem');
    await fireEvent.press(screen.getByRole('button', { name: 'Hepimiz' }));
    expect(screen.getByRole('button', { name: /^Bisküvi\. Favoriler\. Elif için uygun değil\. \S/ })).toBeTruthy();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('follows the person who was chosen on a result meanwhile', async () => {
    await family();
    await getPantry().add(product);
    await render(<HistoryScreen {...props(client())} />);
    await screen.findByRole('button', { name: /^Bisküvi\. Favoriler\. Elif için uygun değil\. \S/ });
    await fireEvent.press(screen.getByRole('button', { name: 'Elif' }));
    await act(async () => showPerson(getSession().people[1]));
    expect(screen.getByRole('button', { name: 'Annem' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByRole('button', { name: /^Bisküvi\. Favoriler\. Annem için Dikkat\. \S/ })).toBeTruthy();
  });

  it('says that the badges are examples or on trial rules', async () => {
    await family();
    await getPantry().add(product);
    await render(<HistoryScreen {...props({ ...client(), testRules: true })} />);
    expect(await screen.findByText(/Kurallar ekip onayında.*Örnek sonuç/)).toBeTruthy();
  });

  it.each(['CAUTION', 'UNVERIFIED', 'NO_ISSUE_FOUND'] as const)('shows the strongest family result when it is %s', async (outcome) => {
    await family();
    await getPantry().add(product);
    const api = {
      ...client(),
      createAnalysis: jest.fn(async () => ({
        ...reviewed,
        results: reviewed.results.map((result) => ({
          ...result, outcome: result.condition_id === 'diyabet' ? outcome : 'NO_ISSUE_FOUND',
        })),
      }) as AnalysisResponse),
    };
    await render(<HistoryScreen {...props(api)} />);
    if (outcome === 'NO_ISSUE_FOUND') {
      await waitFor(() => expect(screen.getByRole('button', { name: new RegExp(`^Bisküvi\\. Favoriler\\. ${t('outcome.NO_ISSUE_FOUND')}\\.`) })).toBeTruthy());
      expect(screen.queryByTestId('badge-pending', { includeHiddenElements: true })).toBeNull();
      expect(screen.getByTestId('badge-NO_ISSUE_FOUND', { includeHiddenElements: true })).toBeTruthy();
    } else {
      expect(await screen.findByRole('button', { name: new RegExp(`^Bisküvi\\. Favoriler\\. Annem için ${t(`outcome.${outcome}`)}\\.`) })).toBeTruthy();
      expect(screen.getByTestId(`badge-${outcome}`, { includeHiddenElements: true })).toBeTruthy();
    }
  });

  it('distinguishes a pending evaluation from an unavailable one on both shelves', async () => {
    await family();
    await getPantry().add(product);
    startManual();
    submitText(product.ingredientsText);
    rememberOpen();
    let reject!: (error: ApiError) => void;
    const real = client();
    const api = {
      ...real,
      createAnalysis: jest.fn(real.createAnalysis).mockImplementationOnce(() => new Promise<AnalysisResponse>((_, fail) => { reject = fail; })),
    };
    jest.useFakeTimers();
    try {
      const view = await render(<HistoryScreen {...props(api)} />);
      expect(screen.getAllByTestId('badge-pending', { includeHiddenElements: true })).toHaveLength(2);
      expect(screen.getByTestId('trip-item')).toHaveProp('accessibilityLabel', expect.stringContaining('Cevap bekleniyor'));
      await act(async () => { reject(new ApiError('network', 'x')); });
      expect(screen.getAllByTestId('badge-unavailable', { includeHiddenElements: true })).toHaveLength(2);
      expect(screen.getByRole('button', { name: 'Bisküvi. Favoriler. Cevap alınamadı.' })).toBeTruthy();
      await view.unmount();
    } finally {
      evaluator.forget();
      jest.useRealTimers();
    }
  });

});

describe('answers for the shelf', () => {
  const stored = (id: string, patch: Partial<Product> = {}): Product => ({ ...product, id, checkedAt: 0, photo: null, ...patch } as Product);
  const settle = () => act(async () => { for (let i = 0; i < 400; i += 1) await Promise.resolve(); });
  const instant = (): ApiClient => ({ listConditions: jest.fn(), createAnalysis: jest.fn(async () => reviewed as AnalysisResponse) });

  it('leaves half of the service\'s limit free however long the shelf is', async () => {
    let time = 0;
    const waits: number[] = [];
    const shelf = createEvaluator({ now: () => time, wait: async (ms) => { waits.push(ms); time += ms; } });
    const api = instant();
    shelf.want(Array.from({ length: 70 }, (_, index) => stored(String(index))), ['colyak'], api);
    await settle();
    expect(api.createAnalysis).toHaveBeenCalledTimes(70);
    expect(waits).toHaveLength(2);
    expect(time).toBeGreaterThanOrEqual(120_000);
  });

  it('goes on by itself after a lost connection, with nothing left out', async () => {
    let time = 0;
    let resume!: () => void;
    const shelf = createEvaluator({ now: () => time, wait: (ms) => new Promise((done) => { resume = () => { time += ms; done(); }; }) });
    const api = instant();
    jest.mocked(api.createAnalysis).mockRejectedValueOnce(new ApiError('network', 'x'));
    shelf.want([stored('1'), stored('2')], ['colyak'], api);
    await settle();
    // Offline is not "being asked": a list must not wait for it.
    expect([shelf.isPending('1'), shelf.isPending('2')]).toEqual([false, false]);
    resume();
    await settle();
    expect(shelf.outcomes(stored('1'), ['colyak'])).toBeDefined();
    expect(shelf.outcomes(stored('2'), ['colyak'])).toBeDefined();
  });

  it('leaves out only the product the service refuses', async () => {
    const shelf = createEvaluator();
    const api = instant();
    jest.mocked(api.createAnalysis).mockRejectedValueOnce(new ApiError('http', 'x', { status: 413 }));
    shelf.want([stored('1'), stored('2')], ['colyak'], api);
    await settle();
    expect(shelf.outcomes(stored('1'), ['colyak'])).toBeUndefined();
    expect(shelf.outcomes(stored('2'), ['colyak'])).toBeDefined();
  });

  it('an answer that comes after everything was deleted is thrown away', async () => {
    const shelf = createEvaluator();
    let answer!: (value: AnalysisResponse) => void;
    const api: ApiClient = { listConditions: jest.fn(), createAnalysis: () => new Promise((done) => { answer = done; }) };
    shelf.want([stored('1')], ['colyak'], api);
    await settle();
    shelf.forget();
    answer(reviewed as AnalysisResponse);
    await settle();
    expect(shelf.get().size).toBe(0);
  });

  it('forgets an answer as soon as the text or the conditions change', async () => {
    const shelf = createEvaluator();
    const api = instant();
    shelf.want([stored('1')], ['colyak'], api);
    await settle();
    expect(shelf.outcomes(stored('1'), ['colyak'])).toMatchObject({ colyak: 'NOT_SUITABLE' });
    expect(shelf.outcomes(stored('1', { ingredientsText: 'Pirinç' }), ['colyak'])).toBeUndefined();
    expect(shelf.outcomes(stored('1'), ['colyak', 'diyabet'])).toBeUndefined();
  });

  it('never counts unread lines as "Engel bulunmadı"', async () => {
    const shelf = createEvaluator();
    shelf.want([stored('1', { complete: false })], ['laktoz_intoleransi'], instant());
    await settle();
    expect(shelf.outcomes(stored('1', { complete: false }), ['laktoz_intoleransi'])!.laktoz_intoleransi).toBe('UNVERIFIED');
  });

  it('says nothing for a person while one condition has no answer', () => {
    expect(worstFor({ conditions: ['a', 'b'] }, { a: 'NO_ISSUE_FOUND' })).toBeNull();
    expect(worstFor({ conditions: ['a', 'b'] }, { a: 'UNVERIFIED', b: 'CAUTION' })).toBe('CAUTION');
    expect(worstFor({ conditions: [] }, {})).toBeNull();
  });
});

describe('Aile', () => {
  it('lists everyone with their conditions, one unknown to this version included', async () => {
    await family();
    updateSession({
      selected: ['kivi_alerjisi', 'sert_kabuklu_alerjisi', 'bilinmeyen'],
      catalog: [...conditions.conditions, { ...conditions.conditions[0], condition_id: 'kivi_alerjisi', name_tr: 'Kivi alerjisi' }],
    });
    const onPerson = jest.fn();
    await render(<FamilyScreen onPerson={onPerson} onAdd={jest.fn()} onGuest={jest.fn()} onSection={jest.fn()} onScan={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Elif. Çölyak' }));
    expect(onPerson).toHaveBeenCalledWith(getSession().people[0].id);
    expect(screen.getByRole('button', { name: `Annem. Kivi alerjisi, Fındık-ceviz vb., ${t('conditions.unknownName')}` })).toBeTruthy();
  });

  it('counts what does not suit without the shelf having been opened first', async () => {
    await family();
    await getPantry().add(product);
    await render(<FamilyScreen client={client()} onPerson={jest.fn()} onAdd={jest.fn()} onGuest={jest.fn()} onSection={jest.fn()} onScan={jest.fn()} />);
    expect(await screen.findByRole('button', { name: 'Elif. Çölyak. 1 ürün uygun değil' })).toBeTruthy();
  });

  it('adds someone and refuses a name that is taken', async () => {
    await family();
    const onDone = jest.fn();
    await render(<WhoScreen adding onDone={onDone} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Annem' }));
    await fireEvent.press(screen.getByRole('button', { name: t('common.continue') }));
    expect(await screen.findByText(t('person.duplicate'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Babam' }));
    await fireEvent.press(screen.getByRole('button', { name: t('common.continue') }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(getSession()).toMatchObject({ personName: 'Babam', selected: [] });
    expect(getSession().people).toHaveLength(3);
  });

  it('reads the conditions out with their row, and saves a name with the keyboard\'s own button', async () => {
    await family();
    const { id, conditions } = getSession().people[0];
    await render(<PersonScreen id={id} onBack={jest.fn()} onConditions={jest.fn()} onVisit={jest.fn()} onCard={jest.fn()} onList={jest.fn()} />);
    expect(conditions).toEqual(['colyak']);
    // Hints can be switched off on the phone; a value is always read.
    expect(screen.getByRole('button', { name: t('person.conditions') })).toHaveAccessibilityValue({ text: 'Çölyak' });
    const input = screen.getByLabelText(t('person.name'));
    await fireEvent.changeText(input, ' Defne ');
    await fireEvent(input, 'submitEditing');
    expect(await screen.findByRole('header', { name: 'Defne' })).toBeTruthy();
  });

  it('renames, recolours and removes a person after a confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await family();
    const { id } = getSession().people[1];
    const onBack = jest.fn();
    await render(<PersonScreen id={id} onBack={onBack} onConditions={jest.fn()} onVisit={jest.fn()} onCard={jest.fn()} onList={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText(t('person.name')), 'Teyzem');
    await fireEvent.press(screen.getByRole('button', { name: t('person.saveName') }));
    expect(await screen.findByRole('header', { name: 'Teyzem' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Yeşil' }));
    await waitFor(() => expect(getSession().people[1].color).toBe(PERSON_COLORS[3]));
    await fireEvent.press(screen.getByRole('button', { name: t('person.remove') }));
    expect(getSession().people).toHaveLength(2);
    await act(async () => { alert.mock.lastCall![2]!.find(({ style }) => style === 'destructive')!.onPress!(); });
    await waitFor(() => expect(onBack).toHaveBeenCalled());
    expect(getSession()).toMatchObject({ personName: 'Elif', selected: ['colyak'] });
  });
});
