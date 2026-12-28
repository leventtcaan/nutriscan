import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { WelcomeScreen } from '../src/features/settings/WelcomeScreen';
import { findForbidden } from '../src/i18n/forbidden';
import { t } from '../src/i18n';
import * as preferences from '../src/state/localPreferences';

const accept = jest.fn().mockResolvedValue(undefined);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

beforeEach(() => {
  accept.mockClear();
  jest.spyOn(preferences, 'useLocalPreferences').mockReturnValue({ accept } as unknown as ReturnType<typeof preferences.useLocalPreferences>);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});
afterEach(() => jest.restoreAllMocks());

it('goes through three pages, one at a time, and starts only at the end', async () => {
  await render(<WelcomeScreen />);
  for (const title of [t('welcome.title1'), t('welcome.title2')]) {
    // Only the page on screen can be reached, by sight or by a screen reader.
    expect(screen.getAllByRole('header').map((header) => header.props.children)).toEqual([title]);
    await press(t('common.continue'));
  }
  expect(screen.getByRole('header', { name: t('welcome.title3') })).toBeTruthy();
  expect(screen.queryByRole('button', { name: t('welcome.skip') })).toBeNull();
  expect(accept).not.toHaveBeenCalled();
  await press(t('welcome.start'));
  await waitFor(() => expect(accept).toHaveBeenCalledTimes(1));
});

it('can be skipped from the first page', async () => {
  await render(<WelcomeScreen />);
  await press(t('welcome.skip'));
  await waitFor(() => expect(accept).toHaveBeenCalledTimes(1));
});

it('a failed save says so and can be tried again', async () => {
  accept.mockRejectedValueOnce(new Error('full'));
  await render(<WelcomeScreen />);
  await press(t('welcome.skip'));
  expect(await screen.findByText(t('welcome.saveError'))).toBeTruthy();
  await press(t('welcome.skip'));
  await waitFor(() => expect(accept).toHaveBeenCalledTimes(2));
});

it('promises nothing about health', () => {
  for (const key of ['title1', 'body1', 'title2', 'body2', 'title3', 'body3'] as const) expect(findForbidden(t(`welcome.${key}`))).toEqual([]);
});
