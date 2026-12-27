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
  color: string;
  conditions: string[];
  /** Stands for this person in every code they show, so a new code replaces the old one on the host's phone. */
  shareKey?: string;
  /** Only for a guest: added from a code, gone at `until`. Times in milliseconds. */
  guest?: { sharedAt: number; until: number };
}

export interface People {
  activeId: string;
  people: Person[];
}

/** Avatar colours of the prototype. */
export const PERSON_COLORS = ['#FFD84A', '#F2A58E', '#A9B8FF', '#B9DDA8'] as const;

export const PEOPLE_KEY = 'nutriscan.people.v1';
/** Written by the first version: a bare list of condition ids. Read once, then replaced by PEOPLE_KEY. */
export const PROFILE_KEY = 'nutriscan.profile.v1';
/** Names the service gave to the chosen conditions, so a card can still name them without a connection. */
export const NAMES_KEY = 'nutriscan.condition-names.v1';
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

/** Null when nothing usable is stored. Records from before colours existed get one by their place. */
function parsePeople(value: unknown): People | null {
  const { activeId, people } = (value ?? {}) as { activeId?: unknown; people?: unknown };
  if (!Array.isArray(people)) return null;
  const usable = people.flatMap((person: Partial<Person> | null, index): Person[] => (
    person && typeof person.id === 'string' && isIds(person.conditions) && (person.name === null || typeof person.name === 'string')
      ? [{
        id: person.id, name: person.name, conditions: person.conditions,
        ...(typeof person.shareKey === 'string' && { shareKey: person.shareKey }),
        // A guest without a readable end would stay for ever, so it ends at once.
        ...(person.guest && { guest: { sharedAt: Number(person.guest.sharedAt) || 0, until: Number(person.guest.until) || 0 } }),
        color: typeof person.color === 'string' && /^#[0-9A-F]{6}$/i.test(person.color) ? person.color : PERSON_COLORS[index % PERSON_COLORS.length],
      }] : []));
  if (usable.length === 0) return null;
  return { activeId: usable.find(({ id }) => id === activeId)?.id ?? usable[0].id, people: usable };
}

export function onePerson(name: string | null, conditions: string[] = [], id = String(Date.now())): People {
  return { activeId: id, people: [{ id, name, color: PERSON_COLORS[0], conditions }] };
}

async function read(): Promise<People> {
  const stored = parsePeople(parse(await SecureStore.getItemAsync(PEOPLE_KEY)));
  if (stored) return stored;
  const old = parse(await SecureStore.getItemAsync(PROFILE_KEY));
  // A fixed id: this person may be read several times before the first write.
  return onePerson(null, isIds(old) ? old : [], '0');
}

async function write(people: People): Promise<void> {
  await SecureStore.setItemAsync(PEOPLE_KEY, JSON.stringify(people), options);
  // The new record is already authoritative. If cleanup fails, the next write can try it again.
  await SecureStore.deleteItemAsync(PROFILE_KEY).catch(() => undefined);
}

export function activePerson({ activeId, people }: People): Person {
  return people.find(({ id }) => id === activeId)!;
}

export const secureProfileStorage: ProfileStorage = {
  load: () => inOrder(async () => activePerson(await read()).conditions),
  save: (ids) => inOrder(async () => {
    const stored = await read();
    await write({
      ...stored,
      people: stored.people.map((person) => (person.id === stored.activeId ? { ...person, conditions: [...ids] } : person)),
    });
  }),
};

/** The conditions of one given person. An editor uses this: who is active can change while it is open. */
export function personStorage(id: string): ProfileStorage {
  const find = ({ people }: People) => {
    const person = people.find((item) => item.id === id);
    if (!person) throw new Error('No such person.');
    return person;
  };
  return {
    load: () => inOrder(async () => find(await read()).conditions),
    save: (ids) => inOrder(async () => {
      const stored = await read();
      find(stored);
      await write({ ...stored, people: stored.people.map((person) => (person.id === id ? { ...person, conditions: [...ids] } : person)) });
    }),
  };
}

export const deviceStorage = {
  async hasSavedPreferences(): Promise<boolean> {
    const values = await Promise.all([PEOPLE_KEY, PROFILE_KEY, NAMES_KEY, INFORMATION_KEY].map((key) => SecureStore.getItemAsync(key)));
    return values.some((value) => value !== null);
  },
  loadPeople: (): Promise<People> => inOrder(read),
  /** Reads, changes and writes in one step, so changes that come together do not lose each other. */
  changePeople: (change: (people: People) => People): Promise<People> => inOrder(async () => {
    const before = await read();
    const after = change(before);
    if (after !== before) await write(after);
    return after;
  }),
  loadNames: (): Promise<Record<string, string>> => inOrder(async () => {
    const stored = parse(await SecureStore.getItemAsync(NAMES_KEY));
    return Object.fromEntries(Object.entries(stored ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  }),
  saveNames: (names: Record<string, string>): Promise<void> => inOrder(() => (
    SecureStore.setItemAsync(NAMES_KEY, JSON.stringify(names), options)
  )),
  async hasAcceptedInformation(): Promise<boolean> {
    return (await SecureStore.getItemAsync(INFORMATION_KEY)) === '1';
  },
  acceptInformation(): Promise<void> {
    return SecureStore.setItemAsync(INFORMATION_KEY, '1', options);
  },
  clearProfile: (): Promise<void> => inOrder(async () => {
    // The old record goes first: if the second step fails, nothing outdated can come back in its place.
    await SecureStore.deleteItemAsync(PROFILE_KEY);
    await SecureStore.deleteItemAsync(NAMES_KEY);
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
