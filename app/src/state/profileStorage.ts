import * as SecureStore from 'expo-secure-store';

export interface ProfileStorage {
  load(): Promise<string[]>;
  save(ids: readonly string[]): Promise<void>;
}

export const PROFILE_KEY = 'nutriscan.profile.v1';
export const INFORMATION_KEY = 'nutriscan.information.v1';

let pendingWrite = Promise.resolve();

function writeProfile(operation: () => Promise<void>): Promise<void> {
  const write = pendingWrite.then(operation);
  pendingWrite = write.catch(() => undefined);
  return write;
}

export const secureProfileStorage: ProfileStorage = {
  async load() {
    await pendingWrite;
    const stored = await SecureStore.getItemAsync(PROFILE_KEY);
    if (stored === null) {
      return [];
    }
    try {
      const ids: unknown = JSON.parse(stored);
      return Array.isArray(ids) && ids.every((id) => typeof id === 'string') ? ids : [];
    } catch {
      return [];
    }
  },
  save(ids) {
    const stored = JSON.stringify(ids);
    // Keep rapid toggles in order, including across screen remounts.
    return writeProfile(() => SecureStore.setItemAsync(PROFILE_KEY, stored, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }));
  },
};

export const deviceStorage = {
  async hasAcceptedInformation(): Promise<boolean> {
    return (await SecureStore.getItemAsync(INFORMATION_KEY)) === '1';
  },
  acceptInformation(): Promise<void> {
    return SecureStore.setItemAsync(INFORMATION_KEY, '1', {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },
  clearProfile(): Promise<void> {
    return writeProfile(() => SecureStore.deleteItemAsync(PROFILE_KEY));
  },
  clearInformation(): Promise<void> {
    return SecureStore.deleteItemAsync(INFORMATION_KEY);
  },
};

export function createMemoryProfileStorage(initial: string[] = []): ProfileStorage & { saved: string[][] } {
  let current = [...initial];
  const saved: string[][] = [];
  return {
    saved,
    async load() {
      return [...current];
    },
    async save(ids) {
      current = [...ids];
      saved.push([...current]);
    },
  };
}
