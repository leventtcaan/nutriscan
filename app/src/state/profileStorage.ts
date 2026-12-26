import * as SecureStore from 'expo-secure-store';

/** The conditions of the active person. */
export interface ProfileStorage {
  load(): Promise<string[]>;
  save(ids: readonly string[]): Promise<void>;
}

export interface Person {
  id: string;
  /** Null means the user themselves. A name never leaves the phone. */
  name: string | null;
  conditions: string[];
}

/** A list from the start, so adding the rest of the family later needs no migration. The demo keeps one person. */
interface People {
  activeId: string;
  people: Person[];
}

export const PEOPLE_KEY = 'nutriscan.people.v1';
/** Written by the first version: a bare list of condition ids. Read once, then replaced by PEOPLE_KEY. */
export const PROFILE_KEY = 'nutriscan.profile.v1';
export const INFORMATION_KEY = 'nutriscan.information.v1';

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

let pendingWrite: Promise<unknown> = Promise.resolve();

// Keep rapid toggles in order, including across screen remounts.
function inOrder<T>(operation: () => Promise<T>): Promise<T> {
  const write = pendingWrite.then(operation);
  pendingWrite = write.catch(() => undefined);
  return write;
}

function parse(stored: string | null): unknown {
  try {
    return stored === null ? null : JSON.parse(stored);
  } catch {
    return null;
  }
}

function isIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string');
}

function isPeople(value: unknown): value is People {
  const { activeId, people } = (value ?? {}) as Partial<People>;
  return Array.isArray(people) && people.every((person) => typeof person?.id === 'string' && isIds(person.conditions)
    && (person.name === null || typeof person.name === 'string')) && people.some(({ id }) => id === activeId);
}

function onePerson(name: string | null, conditions: string[] = []): People {
  const id = String(Date.now());
  return { activeId: id, people: [{ id, name, conditions }] };
}

async function read(): Promise<People> {
  const stored = parse(await SecureStore.getItemAsync(PEOPLE_KEY));
  if (isPeople(stored)) return stored;
  const old = parse(await SecureStore.getItemAsync(PROFILE_KEY));
  return onePerson(null, isIds(old) ? old : []);
}

async function write(people: People): Promise<void> {
  await SecureStore.setItemAsync(PEOPLE_KEY, JSON.stringify(people), options);
  await SecureStore.deleteItemAsync(PROFILE_KEY);
}

function active({ activeId, people }: People): Person {
  return people.find(({ id }) => id === activeId)!;
}

export const secureProfileStorage: ProfileStorage = {
  load: () => inOrder(async () => active(await read()).conditions),
  save: (ids) => inOrder(async () => {
    const stored = await read();
    await write({
      ...stored,
      people: stored.people.map((person) => (person.id === stored.activeId ? { ...person, conditions: [...ids] } : person)),
    });
  }),
};

export const deviceStorage = {
  loadPerson: (): Promise<Person> => inOrder(async () => active(await read())),
  /** Another person starts without conditions: showing one person's result under another's name must not be possible. */
  choosePerson: (name: string | null): Promise<Person> => inOrder(async () => {
    const stored = await read();
    if (active(stored).name === name) return active(stored);
    const next = onePerson(name);
    await write(next);
    return active(next);
  }),
  async hasAcceptedInformation(): Promise<boolean> {
    return (await SecureStore.getItemAsync(INFORMATION_KEY)) === '1';
  },
  acceptInformation(): Promise<void> {
    return SecureStore.setItemAsync(INFORMATION_KEY, '1', options);
  },
  clearProfile: (): Promise<void> => inOrder(async () => {
    // The old record goes first: if the second step fails, nothing outdated can come back in its place.
    await SecureStore.deleteItemAsync(PROFILE_KEY);
    await SecureStore.deleteItemAsync(PEOPLE_KEY);
  }),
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
