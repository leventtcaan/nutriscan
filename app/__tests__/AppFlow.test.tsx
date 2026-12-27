import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import { Alert, StyleSheet } from 'react-native';
import RootLayout from '../app/_layout';
import Family from '../app/family';
import Home from '../app/index';
import OnePerson from '../app/person/[id]';
import StoredProduct from '../app/pantry/[id]';
import Save from '../app/save';
import About from '../app/about';
import Word from '../app/notebook/[word]';
import Notebook from '../app/notebook/index';
import Onboarding from '../app/onboarding';
import Privacy from '../app/privacy';
import Profile from '../app/profile';
import Results from '../app/results';
import Why from '../app/results/[conditionId]';
import Review from '../app/review';
import Settings from '../app/settings';
import Value from '../app/value/[field]';
import Who from '../app/who';
import { api } from '../src/api';
import type { AnalysisResponse } from '../src/api/types';
import { getPantry } from '../src/features/pantry/pantry';
import { t } from '../src/i18n';
import { INFORMATION_KEY, NAMES_KEY, PEOPLE_KEY, PROFILE_KEY, secureProfileStorage } from '../src/state/profileStorage';
import { emptyDraft, getSession, resetSession, updateSession } from '../src/state/session';
import serviceResponses from './reviewedServiceResponses.json';
import { clearTrip } from '../src/state/trip';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only',
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock('../src/features/pantry/deviceFiles', () => {
  const memory = jest.requireActual('./memoryPantryFiles').memoryFiles();
  return { deviceFiles: memory.api, stored: memory.files };
});

jest.mock('../src/api', () => ({
  api: jest.requireActual('../src/api/mock').createMockClient({ delayMs: 0, mode: 'reviewed' }),
}));

const routes = {
  _layout: RootLayout, index: Home, onboarding: Onboarding, who: Who, profile: Profile, review: Review, 'value/[field]': Value,
  results: Results, 'results/[conditionId]': Why, 'pantry/[id]': StoredProduct, family: Family, 'notebook/index': Notebook, 'notebook/[word]': Word, 'person/[id]': OnePerson, save: Save, settings: Settings, privacy: Privacy, about: About,
  scan: () => null,
};
const localValues = new Map<string, string>();
const { stored } = jest.requireMock('../src/features/pantry/deviceFiles') as { stored: Map<string, string> };

beforeEach(() => {
  resetSession();
  clearTrip();
  stored.clear();
  localValues.clear();
  jest.mocked(SecureStore.getItemAsync).mockReset();
  jest.mocked(SecureStore.setItemAsync).mockReset();
  jest.mocked(SecureStore.deleteItemAsync).mockReset();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => localValues.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { localValues.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => { localValues.delete(key); });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function press(name: string) {
  const button = await screen.findByRole('button', { name, disabled: false });
  await fireEvent.press(button);
}

function expectCleanScreen() {
  type Rendered = string | null | { props: Record<string, unknown>; children?: Rendered[] | null };
  function visibleStrings(tree: Rendered | Rendered[]): string[] {
    if (typeof tree === 'string') return [tree];
    if (Array.isArray(tree)) return tree.flatMap(visibleStrings);
    if (!tree) return [];
    const { accessibilityLabel, accessibilityHint, placeholder, value } = tree.props;
    return [
      ...[accessibilityLabel, accessibilityHint, placeholder, value].filter((item): item is string => typeof item === 'string'),
      ...visibleStrings(tree.children ?? []),
    ];
  }
  expect(visibleStrings(screen.toJSON()).join(' ')).not.toMatch(/AGENTS\.md|\bFR-|\beu-/i);
  for (const control of [...screen.getAllByRole('button'), ...screen.queryAllByRole('checkbox'), ...screen.queryAllByRole('keyboardkey')]) {
    const style = StyleSheet.flatten(control.props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
  }
}

/** Chooses a button of the native alert that was opened last. */
async function answerAlert(alert: jest.SpyInstance, text: string) {
  const buttons = alert.mock.lastCall[2] as { text: string; onPress?: () => void }[];
  await act(async () => { buttons.find((button) => button.text === text)!.onPress?.(); });
}

describe('First launch and local data', () => {
  it('gates every route, then asks who and what, keeps the name on the phone and lands on "Tara"', async () => {
    const navigation = await renderRouter(routes, { initialUrl: '/settings' });
    expect(await screen.findByText(t('information.disclaimer'))).toBeTruthy();
    expect(navigation.getPathname()).toBe('/onboarding');
    expect(localValues.has(INFORMATION_KEY)).toBe(false);
    expectCleanScreen();

    await press(t('welcome.start'));
    expect(await screen.findByRole('header', { name: t('who.title') })).toBeTruthy();
    expect(localValues.get(INFORMATION_KEY)).toBe('1');
    expectCleanScreen();
    await press(t('common.continue'));
    expect(screen.getByText(t('who.empty'))).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(t('who.nameLabel')), 'Elif');
    await press(t('common.continue'));

    expect(await screen.findByRole('header', { name: 'Elif neye dikkat ediyor?' })).toBeTruthy();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Çölyak' }));
    expectCleanScreen();
    await press(t('common.continue'));
    expect(await screen.findByRole('button', { name: t('pantry.scan') })).toBeTruthy();
    expect(navigation.getPathname()).toBe('/');
    expect(JSON.parse(localValues.get(PEOPLE_KEY)!).people[0]).toMatchObject({ name: 'Elif', conditions: ['colyak'] });
    expectCleanScreen();
    await press(t('pantry.scan'));
    expect(navigation.getPathname()).toBe('/scan');
  });

  it('opens on "Tara" at a later launch, and reads a profile saved by the first version', async () => {
    localValues.set(INFORMATION_KEY, '1');
    localValues.set(PROFILE_KEY, '["colyak"]');
    const navigation = await renderRouter(routes);
    expect(await screen.findByRole('button', { name: t('pantry.scan') })).toBeTruthy();
    expect(navigation.getPathname()).toBe('/');
    expect(getSession()).toMatchObject({ selected: ['colyak'], personName: null });
  });

  it('deletes everything only after the confirmation, and stays usable when that fails', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    localValues.set(INFORMATION_KEY, '1');
    localValues.set(PROFILE_KEY, '["colyak"]');
    const navigation = await renderRouter(routes, { initialUrl: '/settings' });
    await screen.findByRole('button', { name: t('settings.delete') });
    await act(() => updateSession({ draft: { ...emptyDraft, ingredientsText: 'Buğday unu' } }));
    expectCleanScreen();

    await press(t('settings.delete'));
    await answerAlert(alert, t('common.cancel'));
    expect(localValues.get(PROFILE_KEY)).toBe('["colyak"]');
    expect(getSession().draft.ingredientsText).toBe('Buğday unu');

    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValueOnce(new Error('storage failure'));
    await press(t('settings.delete'));
    await answerAlert(alert, t('settings.deleteConfirm'));
    expect(await screen.findByText(t('settings.deleteError'))).toBeTruthy();
    expect(navigation.getPathname()).toBe('/settings');
    expect(localValues.get(INFORMATION_KEY)).toBe('1');

    await press(t('settings.delete'));
    await answerAlert(alert, t('settings.deleteConfirm'));
    await waitFor(() => expect(navigation.getPathname()).toBe('/onboarding'));
    expect(localValues.size).toBe(0);
    expect(getSession()).toMatchObject({ selected: [], personName: null, draft: emptyDraft, label: null, analysis: null });
    expect(await secureProfileStorage.load()).toEqual([]);
  });

  it('explains where the data goes and what the app is', async () => {
    localValues.set(INFORMATION_KEY, '1');
    localValues.set(PROFILE_KEY, '["colyak"]');
    await renderRouter(routes, { initialUrl: '/settings' });
    await press(t('settings.privacy'));
    expect(await screen.findByText(t('privacy.sentBody'))).toBeTruthy();
    expectCleanScreen();
    await press(t('common.back'));
    await press(t('settings.about'));
    expect(await screen.findByText(t('about.uncertainty'))).toBeTruthy();
    expect(screen.getByText(t('disclaimer'))).toBeTruthy();
    expectCleanScreen();
  });
});

it('types a label, fills the missing number, opens "Neden?" and starts the next product empty', async () => {
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PROFILE_KEY, JSON.stringify(['diyabet', 'hipertansiyon']));
  const navigation = await renderRouter(routes);
  const createAnalysis = jest.spyOn(api, 'createAnalysis');

  await press(t('home.type'));
  await fireEvent.changeText(await screen.findByLabelText(t('text.label')), 'Buğday unu, şeker.');
  expect(navigation.getPathname()).toBe('/review');
  expectCleanScreen();
  await press(t('text.submit'));
  await press('Tuz değerini ekle');
  expect(await screen.findByRole('header', { name: '100 gramda kaç gram tuz?' })).toBeTruthy();
  expectCleanScreen();
  for (const key of ['0', t('value.comma'), '3']) await fireEvent.press(screen.getByLabelText(key));
  await press(t('value.done'));
  await waitFor(() => expect(createAnalysis).toHaveBeenCalledTimes(2));
  expect(createAnalysis).toHaveBeenLastCalledWith({
    ingredients_text: 'Buğday unu, şeker.',
    nutrition: { basis: 'per_100g', salt_g: 0.3 },
    conditions: ['diyabet', 'hipertansiyon'],
  });
  await fireEvent.press((await screen.findAllByTestId('result-card'))[0]);
  expect(await screen.findByText(t('source.eu-1924-2006'))).toBeTruthy();
  expectCleanScreen();
  await press(t('common.back'));
  expect(navigation.getPathname()).toBe('/results');
  expect(createAnalysis).toHaveBeenCalledTimes(2);
  expectCleanScreen();

  await press(t('results.close'));
  await press(t('home.type'));
  expect((await screen.findByLabelText(t('text.label'))).props.defaultValue).toBe('');
  expect(getSession().draft).toEqual(emptyDraft);
});

it('opens the salt entry from the phosphate caution details', async () => {
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PROFILE_KEY, JSON.stringify(['kronik_bobrek']));
  jest.spyOn(api, 'createAnalysis').mockResolvedValue(serviceResponses.missingSodiumWithCaution as AnalysisResponse);
  const navigation = await renderRouter(routes);

  await press(t('home.type'));
  await fireEvent.changeText(await screen.findByLabelText(t('text.label')), 'Tuz, E450.');
  await press(t('text.submit'));
  await fireEvent.press(await screen.findByTestId('result-card'));
  expect(await screen.findByLabelText('Kronik böbrek hastalığı, Dikkat')).toBeTruthy();
  expect(navigation.getPathname()).toBe('/results/kronik_bobrek');
  await press('Tuz değerini ekle');
  expect(await screen.findByRole('header', { name: '100 gramda kaç gram tuz?' })).toBeTruthy();
  expect(navigation.getPathname()).toBe('/value/salt_g');
  expect(getSession().draft.ingredientsText).toBe('Tuz, E450.');
});

it('keeps a product, opens it later with a fresh answer, and deletes it with everything else', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PROFILE_KEY, JSON.stringify(['colyak', 'diyabet']));
  const navigation = await renderRouter(routes);
  await act(() => getPantry().erase());
  const createAnalysis = jest.spyOn(api, 'createAnalysis').mockClear();

  await press(t('home.type'));
  await fireEvent.changeText(await screen.findByLabelText(t('text.label')), 'Buğday unu, şeker.');
  await press(t('text.submit'));
  // Coeliac and wheat flour: the button must not sound like advice to take it.
  await screen.findByRole('button', { name: t('results.saveUnsuitable') });
  expect(screen.queryByRole('button', { name: t('results.save') })).toBeNull();
  await press(t('results.saveUnsuitable'));
  expect(navigation.getPathname()).toBe('/save');
  expectCleanScreen();
  await fireEvent.changeText(await screen.findByLabelText(t('save.nameLabel')), 'Bisküvi');
  await press('Almıyoruz');
  await fireEvent.press(await screen.findByTestId('pantry-item'));
  expect(navigation.getPathname()).toMatch(/^\/pantry\//);
  expectCleanScreen();
  await press(t('product.result'));
  await screen.findAllByTestId('result-card');
  // The shelf's badge, then the result itself: both ask with the very same content.
  expect(createAnalysis.mock.calls.length).toBeGreaterThanOrEqual(2);
  for (const [body] of createAnalysis.mock.calls) expect(body).toEqual(createAnalysis.mock.calls[0][0]);
  expect(stored.get('pantry.json')).not.toMatch(/outcome|Uygun/);

  await press(t('results.close'));
  await fireEvent.press(await screen.findByRole('tab', { name: t('section.family') }));
  expectCleanScreen();
  await press(t('settings.title'));
  await press(t('settings.delete'));
  await answerAlert(alert, t('settings.deleteConfirm'));
  await waitFor(() => expect(navigation.getPathname()).toBe('/onboarding'));
  expect(stored.size).toBe(0);
});

it('adds a second person from "Aile" and comes back to the family', async () => {
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PROFILE_KEY, '["colyak"]');
  const navigation = await renderRouter(routes, { initialUrl: '/family' });
  await press(t('family.add'));
  await press('Annem');
  await press(t('common.continue'));
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Diyabet' }));
  await press(t('common.continue'));
  expect(navigation.getPathname()).toBe('/family');
  expect(JSON.parse(localValues.get(PEOPLE_KEY)!).people).toMatchObject([
    { name: null, conditions: ['colyak'] }, { name: 'Annem', conditions: ['diyabet'] },
  ]);
  await press('Annem. Diyabet');
  await press(t('person.conditions'));
  await waitFor(() => expect(navigation.getPathname()).toBe('/profile'));
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Çölyak' }));
  await press(t('common.continue'));
  expect(navigation.getPathname()).toMatch(/^\/person\//);
  expectCleanScreen();
});

it('moves between the sections and keeps "Dolap" underneath', async () => {
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PROFILE_KEY, '["colyak"]');
  const navigation = await renderRouter(routes);
  for (const [name, path] of [['notebook', '/notebook'], ['family', '/family'], ['notebook', '/notebook'], ['pantry', '/']] as const) {
    await fireEvent.press(await screen.findByRole('tab', { name: t(`section.${name}`) }));
    expect(navigation.getPathname()).toBe(path);
    expectCleanScreen();
  }
});

it('adds a person with "Dolap" underneath without touching anyone else', async () => {
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PROFILE_KEY, '["colyak"]');
  await renderRouter(routes);
  await fireEvent.press(await screen.findByRole('tab', { name: t('section.family') }));
  await press(t('family.add'));
  await press('Annem');
  await press(t('common.continue'));
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Diyabet' }));
  await waitFor(() => expect(JSON.parse(localValues.get(PEOPLE_KEY)!).people).toMatchObject([
    { name: null, conditions: ['colyak'] }, { name: 'Annem', conditions: ['diyabet'] },
  ]));
  expect(getSession().people.map(({ conditions }) => conditions)).toEqual([['colyak'], ['diyabet']]);
});

it('a family where nobody has a condition yet is not sent back to the first launch', async () => {
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PEOPLE_KEY, JSON.stringify({ activeId: '1', people: [{ id: '1', name: 'Elif', conditions: [] }, { id: '2', name: 'Annem', conditions: [] }] }));
  const navigation = await renderRouter(routes);
  await waitFor(() => expect(navigation.getPathname()).toBe('/family'));
  expect(getSession().people).toHaveLength(2);
});

it('remembers the names of chosen conditions for a start without a connection, and forgets them with the rest', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PEOPLE_KEY, JSON.stringify({ activeId: '1', people: [{ id: '1', name: 'Elif', conditions: ['kivi_alerjisi'] }] }));
  const { conditions } = await api.listConditions();
  const list = jest.spyOn(api, 'listConditions').mockResolvedValue({
    versions: {}, conditions: [...conditions, { ...conditions[0], condition_id: 'kivi_alerjisi', name_tr: 'Kivi alerjisi' }],
  } as never);
  const first = await renderRouter(routes);
  await waitFor(() => expect(localValues.get(NAMES_KEY)).toBe('{"kivi_alerjisi":"Kivi alerjisi"}'));
  await first.unmount();

  resetSession();
  list.mockRejectedValue(new Error('offline'));
  await renderRouter(routes, { initialUrl: '/family' });
  expect(await screen.findByRole('button', { name: 'Elif. Kivi alerjisi' })).toBeTruthy();
  await press(t('settings.title'));
  await press(t('settings.delete'));
  await answerAlert(alert, t('settings.deleteConfirm'));
  await waitFor(() => expect(localValues.size).toBe(0));
});
