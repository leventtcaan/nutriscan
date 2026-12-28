import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Appearance } from 'react-native';
import golden from '../../tests/golden/front-matching.json';
import type { ApiClient } from '../src/api/client';
import { connectCatalogue, getMatcher, loadCatalogue } from '../src/features/products/catalogueStore';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { t } from '../src/i18n';
import { changeSettings, connectSettings, DEFAULTS, getSettings } from '../src/state/settings';
import { memoryFiles } from './memoryPantryFiles';

jest.mock('../src/state/localPreferences', () => ({ useLocalPreferences: () => ({ status: 'accepted', erase: jest.fn() }) }));

const no = () => {};
const show = () => render(<SettingsScreen onBack={no} onGuide={no} onSources={no} onPrivacy={no} onTour={no} onAbout={no} />);
const colorScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => {});

beforeEach(() => {
  connectSettings({ read: () => null, write: no });
  connectCatalogue(null);
  colorScheme.mockClear();
});

describe('settings', () => {
  it('keeps the theme for the app alone, whatever the phone uses', async () => {
    let stored: string | null = null;
    connectSettings({ read: () => stored, write: (text) => { stored = text; } });
    await show();
    await fireEvent.press(screen.getByRole('radio', { name: t('settings.theme.light') }));
    expect(colorScheme).toHaveBeenLastCalledWith('light');
    expect(screen.getByRole('radio', { name: t('settings.theme.light') })).toBeChecked();

    // The next start.
    changeSettings(DEFAULTS);
    expect(colorScheme).toHaveBeenLastCalledWith(null);
    connectSettings({ read: () => '{"theme":"light","autoRead":false}', write: no });
    expect(colorScheme).toHaveBeenLastCalledWith('light');
    expect(getSettings()).toEqual({ theme: 'light', autoRead: false, front: true, light: false, ring: true, history: 'ask', readUnknown: 'ask' });
    expect(stored).toContain('"theme"');
  });

  it('starts with the defaults when the file is broken, and still works when it cannot be written', () => {
    connectSettings({ read: () => '{"theme":7,', write: () => { throw new Error('full'); } });
    expect(getSettings()).toEqual(DEFAULTS);
    changeSettings({ light: true });
    expect(getSettings().light).toBe(true);
  });

  it('switches the camera reading off', async () => {
    await show();
    await fireEvent(screen.getByLabelText(t('settings.autoRead')), 'valueChange', false);
    expect(getSettings().autoRead).toBe(false);
  });
});

describe('the list of product names', () => {
  const catalogue = { ...golden.catalogue, attribution: {} } as never;
  const client = (getCatalogue: ApiClient['getCatalogue']) => ({ getCatalogue }) as ApiClient;

  it('is downloaded once a day and kept on the phone', async () => {
    const { api } = memoryFiles();
    const ask = jest.fn().mockResolvedValue(catalogue);
    connectCatalogue(api);
    await loadCatalogue({ client: client(ask), now: () => 0 });
    expect(getMatcher()!('Deneme\nKakaolu Gofret')[0]).toMatchObject({ name: 'Kakaolu Gofret', sure: true });
    connectCatalogue(api);
    await loadCatalogue({ client: client(ask), now: () => 1000 });
    expect(getMatcher()).not.toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    await loadCatalogue({ client: client(ask), now: () => 2 * 86_400_000 });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('stays as it was without a connection, and says so when it was asked for', async () => {
    connectCatalogue(memoryFiles().api);
    await loadCatalogue({ client: client(jest.fn().mockResolvedValue(catalogue)), now: () => 0 });
    await loadCatalogue({ client: client(jest.fn().mockRejectedValue(new Error('x'))), force: true });
    expect(getMatcher()).not.toBeNull();
    await show();
    await waitFor(() => expect(screen.getByText(t('settings.catalogueError'))).toBeTruthy());
  });
});
