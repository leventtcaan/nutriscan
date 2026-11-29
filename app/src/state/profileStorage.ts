import * as SecureStore from 'expo-secure-store';

export interface ProfileStorage {
  load(): Promise<string[]>;
  save(ids: readonly string[]): Promise<void>;
}

export const PROFILE_KEY = 'nutriscan.profile.v1';

let pendingWrite = Promise.resolve();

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
    const write = pendingWrite.then(() => SecureStore.setItemAsync(PROFILE_KEY, stored, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }));
    pendingWrite = write.catch(() => undefined);
    return write;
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
