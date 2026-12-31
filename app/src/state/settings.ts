import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';

export interface Settings {
  /** `system` follows the phone. */
  theme: 'system' | 'light' | 'dark';
  /** The camera reads without a button. */
  autoRead: boolean;
  /** The camera knows a product by its front. */
  front: boolean;
  /** The camera's light is on when it opens. */
  light: boolean;
  /** The nutrition ring is drawn. */
  ring: boolean;
  /** Whether looked-at products stay on the phone. `ask`: not answered yet, and treated as `night` until it is. */
  history: 'ask' | 'keep' | 'night';
  /** May a language model be asked? The photo of a pack nobody knows waits for a "yes", and "no" keeps photos on the phone. `off` covers names and words too. */
  readUnknown: 'ask' | 'yes' | 'no' | 'off';
}

export const DEFAULTS: Settings = { theme: 'system', autoRead: true, front: true, light: false, ring: true, history: 'ask', readUnknown: 'ask' };

/** Where they are kept on the phone. Read before the first screen is drawn, or the wrong theme would flash. */
export interface SettingsFile {
  read(): string | null;
  write(text: string): void;
}

let file: SettingsFile | null = null;
let settings = DEFAULTS;
const listeners = new Set<() => void>();

function parse(text: string | null): Settings {
  let stored: Partial<Settings> | null = null;
  try {
    stored = JSON.parse(text ?? 'null');
  } catch {
    // An unreadable file is the same as none.
  }
  const flag = (value: unknown, otherwise: boolean) => (typeof value === 'boolean' ? value : otherwise);
  return {
    theme: stored?.theme === 'light' || stored?.theme === 'dark' ? stored.theme : 'system',
    autoRead: flag(stored?.autoRead, DEFAULTS.autoRead), front: flag(stored?.front, DEFAULTS.front), light: flag(stored?.light, DEFAULTS.light),
    ring: flag(stored?.ring, DEFAULTS.ring),
    readUnknown: stored?.readUnknown === 'yes' || stored?.readUnknown === 'no' || stored?.readUnknown === 'off' ? stored.readUnknown : 'ask',
    history: stored?.history === 'keep' || stored?.history === 'night' ? stored.history : 'ask',
  };
}

function apply(next: Settings) {
  if (next.theme !== settings.theme) Appearance.setColorScheme(next.theme === 'system' ? null : next.theme);
  settings = next;
  listeners.forEach((listener) => listener());
}

/** Called once at startup. */
export function connectSettings(device: SettingsFile): void {
  file = device;
  try {
    apply(parse(device.read()));
  } catch {
    apply(DEFAULTS);
  }
}

export const getSettings = () => settings;

/** Takes effect at once; when it cannot be written, it holds until the app is closed. */
export function changeSettings(change: Partial<Settings>): void {
  apply({ ...settings, ...change });
  try {
    file?.write(JSON.stringify(settings));
  } catch {
    // Said above.
  }
}

export function useSettings(): Settings {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, getSettings, getSettings);
}
