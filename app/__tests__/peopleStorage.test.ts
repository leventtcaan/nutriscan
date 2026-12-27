import * as SecureStore from 'expo-secure-store';
import { choosePerson } from '../src/state/people';
import { activePerson, deviceStorage, PEOPLE_KEY, personStorage, PROFILE_KEY, secureProfileStorage } from '../src/state/profileStorage';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));

const values = new Map<string, string>();
beforeEach(() => {
  values.clear();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => values.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { values.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => { values.delete(key); });
});

describe('people on the phone', () => {
  it('keeps the name and the conditions of the active person together', async () => {
    await choosePerson('Elif');
    await secureProfileStorage.save(['colyak']);
    expect(activePerson(await deviceStorage.loadPeople())).toMatchObject({ name: 'Elif', conditions: ['colyak'] });
    expect(await secureProfileStorage.load()).toEqual(['colyak']);
    expect(JSON.parse(values.get(PEOPLE_KEY)!).people).toHaveLength(1);
  });

  it('another person starts with no condition; choosing the same one keeps them', async () => {
    await choosePerson(null);
    await secureProfileStorage.save(['colyak']);
    await choosePerson(null);
    expect(await secureProfileStorage.load()).toEqual(['colyak']);
    await choosePerson('Annem');
    expect(await secureProfileStorage.load()).toEqual([]);
  });

  it('reads the profile saved by the previous version as the user themselves', async () => {
    values.set(PROFILE_KEY, '["diyabet"]');
    expect(activePerson(await deviceStorage.loadPeople())).toMatchObject({ name: null, conditions: ['diyabet'] });
    await secureProfileStorage.save(['diyabet', 'colyak']);
    expect(await secureProfileStorage.load()).toEqual(['diyabet', 'colyak']);
  });

  it('treats an editor save as complete once the new record is written, even if legacy cleanup fails', async () => {
    values.set(PROFILE_KEY, '["diyabet"]');
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValueOnce(new Error('cannot delete legacy record'));
    await expect(personStorage('0').save(['colyak'])).resolves.toBeUndefined();
    expect(await secureProfileStorage.load()).toEqual(['colyak']);
  });

  it('a half-failed erase cannot bring an old profile back', async () => {
    values.set(PROFILE_KEY, '["diyabet"]');
    await secureProfileStorage.save(['colyak']);
    expect(values.has(PROFILE_KEY)).toBe(false);
    values.set(PROFILE_KEY, '["diyabet"]');
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValueOnce(new Error('storage failure'));
    await expect(deviceStorage.clearProfile()).rejects.toThrow();
    expect((activePerson(await deviceStorage.loadPeople())).conditions).toEqual(['colyak']);
  });

  it('forgets everything, the old profile included, and survives a damaged record', async () => {
    values.set(PROFILE_KEY, '["diyabet"]');
    await choosePerson('Elif');
    await deviceStorage.clearProfile();
    expect(values.size).toBe(0);
    values.set(PEOPLE_KEY, '{broken');
    expect(activePerson(await deviceStorage.loadPeople())).toMatchObject({ name: null, conditions: [] });
  });
});
