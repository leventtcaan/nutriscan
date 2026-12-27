import { useEffect, useMemo } from 'react';
import { activePerson, deviceStorage, onePerson, type People, PERSON_COLORS, type Person } from './profileStorage';
import { type Session, updateSession, useSession } from './session';

export { PERSON_COLORS } from './profileStorage';
export type { Person } from './profileStorage';

export class PersonError extends Error {
  constructor(readonly reason: 'duplicate' | 'last') {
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

export const loadPeople = async () => apply(await deviceStorage.loadPeople());

/** First launch: whoever was started before is replaced, with nothing carried over to another name. */
export const choosePerson = async (name: string | null) => apply(await deviceStorage.changePeople((stored) => (
  stored.people.length === 1 && activePerson(stored).name === name ? stored : onePerson(name)
)));

export const addPerson = async (name: string | null) => apply(await deviceStorage.changePeople((stored) => {
  refuseTaken(stored, name);
  const used = stored.people.map(({ color }) => color);
  const color = PERSON_COLORS.find((item) => !used.includes(item)) ?? PERSON_COLORS[stored.people.length % PERSON_COLORS.length];
  const id = `${Date.now()}-${stored.people.length}`;
  return { activeId: id, people: [...stored.people, { id, name, color, conditions: [] }] };
}));

export const editPerson = async (id: string, patch: Partial<Pick<Person, 'name' | 'color'>>) => (
  apply(await deviceStorage.changePeople((stored) => {
    if (patch.name !== undefined) refuseTaken(stored, patch.name, id);
    return { ...stored, people: stored.people.map((person) => (person.id === id ? { ...person, ...patch } : person)) };
  }))
);

export const removePerson = async (id: string) => apply(await deviceStorage.changePeople((stored) => {
  const people = stored.people.filter((person) => person.id !== id);
  if (people.length === 0) throw new PersonError('last');
  return { activeId: stored.activeId === id ? people[0].id : stored.activeId, people };
}));

export const activatePerson = async (id: string) => apply(await deviceStorage.changePeople((stored) => (
  stored.activeId === id || !stored.people.some((person) => person.id === id) ? stored : { ...stored, activeId: id }
)));

/** Takes conditions the service no longer knows out of every profile, and tells whose they were. */
export async function dropUnsupported(supported: readonly string[]): Promise<{ person: Person; conditions: string[] }[]> {
  let removed: { person: Person; conditions: string[] }[] = [];
  const next = await deviceStorage.changePeople((stored) => {
    removed = stored.people
      .map((person) => ({ person, conditions: person.conditions.filter((id) => !supported.includes(id)) }))
      .filter(({ conditions }) => conditions.length > 0);
    return removed.length === 0 ? stored : {
      ...stored,
      people: stored.people.map((person) => ({ ...person, conditions: person.conditions.filter((id) => supported.includes(id)) })),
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
