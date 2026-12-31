import { useEffect, useMemo } from 'react';
import { t } from '../i18n';
import { activePerson, deviceStorage, onePerson, type People, PERSON_COLORS, type Person } from './profileStorage';
import { type GuestCode, guestId, isGuest, newShareKey } from '../features/guest/guestCode';
import { getSession, type Session, updateSession, useSession } from './session';

export { PERSON_COLORS } from './profileStorage';
export type { Person } from './profileStorage';

export class PersonError extends Error {
  constructor(readonly reason: 'duplicate' | 'last' | 'older' | 'expired') {
    super(reason);
  }
}

function apply(stored: People): Person {
  const person = activePerson(stored);
  updateSession({ people: stored.people, personId: person.id, personName: person.name, selected: person.conditions });
  return person;
}

const same = (a: string | null, b: string | null) => a?.toLocaleLowerCase('tr-TR') === b?.toLocaleLowerCase('tr-TR');

function refuseTaken({ people }: People, name: string | null, except?: string) {
  if (people.some((person) => person.id !== except && same(person.name, name))) throw new PersonError('duplicate');
}

const nextColor = (people: readonly Person[]) => (
  PERSON_COLORS.find((item) => people.every(({ color }) => color !== item)) ?? PERSON_COLORS[people.length % PERSON_COLORS.length]
);

/** Without the guests whose visit is over. The host is never a guest, so someone is always left. */
function withoutExpired(stored: People, now: number): People {
  const people = stored.people.filter(({ guest }) => !guest || guest.until > now);
  if (people.length === stored.people.length || people.length === 0) return stored;
  return { activeId: people.some(({ id }) => id === stored.activeId) ? stored.activeId : people[0].id, people };
}

/** Takes out guests whose time is over, here and on the phone. */
export const dropExpiredGuests = async (now = Date.now()) => apply(await deviceStorage.changePeople((stored) => withoutExpired(stored, now)));

export const loadPeople = () => dropExpiredGuests();

/** Adds the person a code speaks for, or brings them up to date. Whoever is active stays active. */
export const addGuest = async ({ key, name, conditions, sharedAt, until }: GuestCode) => {
  const id = guestId(key);
  apply(await deviceStorage.changePeople((stored) => {
    // The host may have thought about it until the visit was over.
    if (until <= Date.now()) throw new PersonError('expired');
    const before = stored.people.find((person) => person.id === id);
    // The same code again changes nothing; an old picture found again must not bring old needs back.
    if (before?.guest?.sharedAt === sharedAt) return stored;
    if (before?.guest && before.guest.sharedAt > sharedAt) throw new PersonError('older');
    const others = stored.people.filter((person) => person.id !== id);
    const shown = others.some((person) => same(person.name, name)) ? t('guest.sameName', { name }) : name;
    const guest: Person = { id, name: shown, conditions, color: before?.color ?? nextColor(others), guest: { sharedAt, until } };
    return { ...stored, people: before ? stored.people.map((person) => (person.id === id ? guest : person)) : [...stored.people, guest] };
  }));
};

/** The key for this person's codes; made the first time they share. */
export async function shareKeyOf(id: string): Promise<string> {
  const known = getSession().people.find((person) => person.id === id)?.shareKey;
  if (known) return known;
  const { people } = await deviceStorage.changePeople((stored) => (stored.people.find((person) => person.id === id)?.shareKey ? stored : {
    ...stored, people: stored.people.map((person) => (person.id === id ? { ...person, shareKey: newShareKey() } : person)),
  }));
  updateSession({ people });
  return people.find((person) => person.id === id)!.shareKey!;
}

/** First launch: whoever was started before is replaced, with nothing carried over to another name. */
export const choosePerson = async (name: string | null) => apply(await deviceStorage.changePeople((stored) => (
  stored.people.length === 1 && activePerson(stored).name === name ? stored : onePerson(name)
)));

export const addPerson = async (name: string | null) => apply(await deviceStorage.changePeople((stored) => {
  refuseTaken(stored, name);
  const id = `${Date.now()}-${stored.people.length}`;
  return { activeId: id, people: [...stored.people, { id, name, color: nextColor(stored.people), conditions: [] }] };
}));

export const editPerson = async (id: string, patch: Partial<Pick<Person, 'name' | 'color'>>) => (
  apply(await deviceStorage.changePeople((stored) => {
    if (patch.name !== undefined) refuseTaken(stored, patch.name, id);
    return { ...stored, people: stored.people.map((person) => (person.id === id ? { ...person, ...patch } : person)) };
  }))
);

export const removePerson = async (id: string) => apply(await deviceStorage.changePeople((stored) => {
  const people = stored.people.filter((person) => person.id !== id);
  // A guest leaves by itself, so it cannot be the only one left.
  if (people.every(isGuest)) throw new PersonError('last');
  return { activeId: stored.activeId === id ? people[0].id : stored.activeId, people };
}));

/**
 * Takes conditions the service no longer knows out of every profile, and tells whose they were. A guest leaves instead:
 * the host cannot know that something is missing from what the guest gave them.
 */
export async function dropUnsupported(supported: readonly string[]): Promise<{ person: Person; conditions: string[] }[]> {
  let removed: { person: Person; conditions: string[] }[] = [];
  const next = await deviceStorage.changePeople((stored) => {
    removed = stored.people
      .map((person) => ({ person, conditions: person.conditions.filter((id) => !supported.includes(id)) }))
      .filter(({ conditions }) => conditions.length > 0);
    return removed.length === 0 ? stored : {
      ...stored,
      people: stored.people.filter((person) => !person.guest || !removed.some((item) => item.person.id === person.id))
        .map((person) => ({ ...person, conditions: person.conditions.filter((id) => supported.includes(id)) })),
    };
  });
  if (removed.length > 0) apply(next);
  return removed;
}

/** Switches on screen at once. The phone only remembers it for the next start, so a failed write loses nothing. */
export function showPerson({ id, name, conditions }: Person): void {
  updateSession({ personId: id, personName: name, selected: conditions });
  deviceStorage.changePeople((stored) => (
    stored.activeId === id || !stored.people.some((person) => person.id === id) ? stored : { ...stored, activeId: id }
  )).catch(() => undefined);
}

/** "Annem" is what the family calls someone, not the name a stranger should read. */
export const isFamilyWord = (name: string | null | undefined): boolean => (
  [t('who.mother'), t('who.father'), t('who.child')].includes(name ?? '')
);

/** People the app can answer for; someone just added has no condition yet. */
export function readyPeople({ people }: Pick<Session, 'people'>): Person[] {
  return people.filter(({ conditions }) => conditions.length > 0);
}

export function unfinishedPeople({ people }: Pick<Session, 'people'>): Person[] {
  return people.filter(({ conditions }) => conditions.length === 0);
}

/**
 * Everyone's conditions, each once. One request answers for the whole family, and the service learns neither names nor
 * how many people there are.
 */
export function askedConditions({ people, selected }: Pick<Session, 'people' | 'selected'>): string[] {
  return [...new Set([...people.flatMap(({ conditions }) => conditions), ...selected])];
}

/** The same array until someone's conditions change, so effects do not run on every update. */
export function useAskedConditions(): string[] {
  const { people, selected } = useSession();
  const key = askedConditions({ people, selected }).join();
  return useMemo(() => key.split(',').filter(Boolean), [key]);
}

/** When the active person was just added and has no condition yet, carries on with someone the app can answer for. */
export function useReadyPerson(focused: boolean): void {
  const session = useSession();
  const [first] = readyPeople(session);
  // Only for the page in front: underneath an editor it would pull the active person away from it.
  const waiting = focused && session.selected.length === 0;
  useEffect(() => {
    if (waiting && first) showPerson(first);
  }, [first, waiting]);
}
