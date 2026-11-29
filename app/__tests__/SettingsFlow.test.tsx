import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import { StyleSheet } from 'react-native';
import RootLayout from '../app/_layout';
import Profile from '../app/index';
import Information from '../app/information';
import Onboarding from '../app/onboarding';
import Results from '../app/results';
import Why from '../app/results/[conditionId]';
import Review from '../app/review';
import Settings from '../app/settings';
import { api } from '../src/api';
import type { AnalysisResponse } from '../src/api/types';
import { t } from '../src/i18n';
import { INFORMATION_KEY, PROFILE_KEY, secureProfileStorage } from '../src/state/profileStorage';
import { emptyDraft, getSession, resetSession, updateSession } from '../src/state/session';
import serviceResponses from './reviewedServiceResponses.json';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only',
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock('../src/api', () => ({
  api: jest.requireActual('../src/api/mock').createMockClient({ delayMs: 0, mode: 'reviewed' }),
}));

const routes = {
  _layout: RootLayout, index: Profile, onboarding: Onboarding, information: Information,
  review: Review, results: Results, 'results/[conditionId]': Why, settings: Settings,
};
const localValues = new Map<string, string>();

beforeEach(() => {
  resetSession();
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
  for (const control of [...screen.getAllByRole('button'), ...screen.queryAllByRole('checkbox')]) {
    const style = StyleSheet.flatten(control.props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
  }
}

describe('Onboarding and local privacy routes', () => {
  it('gates a direct app route, saves the ack locally, and opens the information again from Settings', async () => {
    const navigation = await renderRouter(routes, { initialUrl: '/settings' });
    expect(await screen.findByText(t('information.subtitle'))).toBeTruthy();
    expect(navigation.getPathname()).toBe('/onboarding');
    expect(localValues.has(INFORMATION_KEY)).toBe(false);
    expect(screen.queryByText(t('settings.privacy'))).toBeNull();
    expectCleanScreen();

    await press(t('information.accept'));
    expect(await screen.findByRole('checkbox', { name: 'Çölyak' })).toBeTruthy();
    expect(navigation.getPathname()).toBe('/');
    expect(localValues.get(INFORMATION_KEY)).toBe('1');
    expectCleanScreen();

    await press(t('settings.title'));
    expect(await screen.findByText(t('settings.privacy'))).toBeTruthy();
    expectCleanScreen();
    await press(t('information.title'));
    expect(await screen.findByText(t('information.disclaimer'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('information.accept') })).toBeNull();
    expectCleanScreen();
  });

  it('opens the profile on a later launch and clears local preferences and memory only after confirmation', async () => {
    localValues.set(INFORMATION_KEY, '1');
    localValues.set(PROFILE_KEY, JSON.stringify(['colyak']));
    const navigation = await renderRouter(routes);
    const condition = await screen.findByRole('checkbox', { name: 'Çölyak' });
    expect(condition.props.accessibilityState.checked).toBe(true);
    expect(screen.queryByRole('button', { name: t('information.accept') })).toBeNull();
    await act(() => updateSession({
      draft: { ...emptyDraft, ingredientsText: 'Buğday unu' },
      reviewTouched: new Set(['ingredients_text']),
    }));

    await press(t('settings.title'));
    expect(await screen.findByText(t('settings.noServerRecord'))).toBeTruthy();
    await press(t('settings.delete'));
    await press(t('common.cancel'));
    expect(localValues.get(PROFILE_KEY)).toBe('["colyak"]');
    expect(getSession().draft.ingredientsText).toBe('Buğday unu');

    await press(t('settings.delete'));
    await press(t('settings.deleteConfirm'));
    expect(await screen.findByText(t('information.subtitle'))).toBeTruthy();
    expect(navigation.getPathname()).toBe('/onboarding');
    expect(localValues.size).toBe(0);
    expect(getSession()).toEqual({ selected: [], catalog: [], draft: emptyDraft, reviewTouched: new Set(), analysis: null });
    expect(await secureProfileStorage.load()).toEqual([]);
  });

  it('keeps Settings available when deleting preferences fails, then recovers on retry', async () => {
    localValues.set(INFORMATION_KEY, '1');
    localValues.set(PROFILE_KEY, '["colyak"]');
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValueOnce(new Error('storage failure'));
    const navigation = await renderRouter(routes, { initialUrl: '/settings' });

    await press(t('settings.delete'));
    await press(t('settings.deleteConfirm'));
    expect(await screen.findByText(t('settings.deleteError'))).toBeTruthy();
    expect(navigation.getPathname()).toBe('/settings');
    expect(localValues.get(INFORMATION_KEY)).toBe('1');
    await press(t('settings.deleteConfirm'));
    await waitFor(() => expect(navigation.getPathname()).toBe('/onboarding'));
    expect(localValues.size).toBe(0);
  });
});

it('returns from a result to the exact missing nutrient and starts a fresh manual entry', async () => {
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PROFILE_KEY, JSON.stringify(['diyabet', 'hipertansiyon']));
  const navigation = await renderRouter(routes);
  const createAnalysis = jest.spyOn(api, 'createAnalysis');

  await press(t('profile.continue', { count: 2 }));
  await screen.findByLabelText(t('review.ingredientsLabel'));
  expect(navigation.getPathname()).toBe('/review');
  expectCleanScreen();
  await fireEvent.changeText(await screen.findByLabelText(t('review.ingredientsLabel')), 'Buğday unu, şeker.');
  await press(t('review.analyze'));
  await press('Tuz değerini ekle');
  const salt = await screen.findByLabelText('Tuz (g)');
  expect(navigation.getPathname()).toBe('/review');
  expectCleanScreen();
  expect(salt.props.autoFocus).toBe(true);
  expect(screen.queryByLabelText(t('nutrition.sodium_g'))).toBeNull();
  expect(screen.queryByLabelText(t('nutrition.sugars_g'))).toBeNull();
  for (const input of [t('review.ingredientsLabel'), 'Tuz (g)']) {
    const style = StyleSheet.flatten(screen.getByLabelText(input).props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
  }
  await fireEvent.changeText(salt, '0,3');
  await press(t('review.analyze'));
  await screen.findByRole('button', { name: t('results.newLabel') });
  expect(createAnalysis).toHaveBeenLastCalledWith({
    ingredients_text: 'Buğday unu, şeker.',
    nutrition: { basis: 'per_100g', salt_g: 0.3 },
    conditions: ['diyabet', 'hipertansiyon'],
  });
  expectCleanScreen();
  await press('Diyabet, Dikkat. Şekerler 48 g / 100 g (5 g sınırının üstünde).');
  expect(await screen.findByText(t('source.eu-1924-2006'))).toBeTruthy();
  expectCleanScreen();
  await press(t('common.back'));
  await press(t('results.newLabel'));
  await screen.findByLabelText(t('review.ingredientsLabel'));
  expect(navigation.getPathname()).toBe('/review');
  expect(screen.getByLabelText(t('review.ingredientsLabel')).props.value).toBe('');
  expect(screen.getByLabelText(t('nutrition.sugars_g'))).toBeTruthy();
  expect(screen.getByLabelText('Tuz (g)').props.autoFocus).toBe(false);
  expect(screen.getByLabelText('Tuz (g)').props.value).toBe('');
  expect(getSession().reviewTouched.size).toBe(0);
});

it('opens Review on salt from the phosphate caution details', async () => {
  localValues.set(INFORMATION_KEY, '1');
  localValues.set(PROFILE_KEY, JSON.stringify(['kronik_bobrek']));
  jest.spyOn(api, 'createAnalysis').mockResolvedValue(serviceResponses.missingSodiumWithCaution as AnalysisResponse);
  const navigation = await renderRouter(routes);

  await press(t('profile.continue', { count: 1 }));
  await fireEvent.changeText(await screen.findByLabelText(t('review.ingredientsLabel')), 'Tuz, E450.');
  await press(t('review.analyze'));
  const card = await screen.findByTestId('result-card');
  await fireEvent.press(card);
  expect(await screen.findByLabelText('Kronik böbrek hastalığı, Dikkat')).toBeTruthy();
  expect(navigation.getPathname()).toBe('/results/kronik_bobrek');
  await press('Tuz değerini ekle');

  expect((await screen.findByLabelText('Tuz (g)')).props.autoFocus).toBe(true);
  expect(navigation.getPathname()).toBe('/review');
  expect(screen.getByLabelText(t('review.ingredientsLabel')).props.value).toBe('Tuz, E450.');
});
