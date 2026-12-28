import { useSyncExternalStore } from 'react';
import type { PantryFiles } from '../features/pantry/pantryStore';
import type { ScannedLabel } from '../features/scan/types';
import { getSession, type Session, updateSession } from './session';

/** What it takes to open a product again exactly as it was left, corrections included. */
type Open = Pick<Session, 'draft' | 'label' | 'unread' | 'textEdited' | 'absent' | 'stored'> & Partial<Pick<Session, 'pack' | 'record'>>;

export interface TripItem extends Open {
  id: string;
  /** When it was first looked at. */
  at: number;
}

/**
 * Everything looked at today and not put into "Dolap" yet, newest first. People scan several packs in a row and decide
 * afterwards, and the phone may close the app in between, so it is kept on the phone until midnight and never sent.
 */
let items: readonly TripItem[] = [];
let count = 0;
let files: PantryFiles | null = null;
let now: () => number = Date.now;
let forget: (photoUri: string) => void = () => {};
/** The file that holds a label's photo; missing while the copy is being made or when it failed. */
let copies = new WeakMap<ScannedLabel, string>();
let writing: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
const LIMIT = 30;
const VERSION = 1;
const FILE = 'trip.json';
const NEXT = 'trip.next.json';

const isToday = ({ at }: Pick<TripItem, 'at'>) => new Date(at).toDateString() === new Date(now()).toDateString();

function publish(next: readonly TripItem[]) {
  const gone = items.filter((item) => !next.includes(item));
  items = next;
  listeners.forEach((listener) => listener());
  gone.forEach(({ label }) => {
    const uri = label?.photo.uri;
    if (uri && !holdsPhoto(uri) && getSession().label?.photo.uri !== uri) forget(uri);
  });
  writing = writing.then(store).catch(() => undefined);
}

/** Called once at startup. `onUnused`: what to do with a camera photo that no product needs any more. */
export function connectTrip(device: PantryFiles | null, { onUnused = () => {}, clock = Date.now }: {
  onUnused?: (photoUri: string) => void; clock?: () => number;
} = {}): void {
  files = device;
  forget = onUnused;
  now = clock;
}

/** The list in memory stays right when this fails; only a restart would lose it. */
async function store() {
  const device = files;
  if (!device) return;
  const current = items;
  if (current.length === 0) return device.clear();
  for (const { id, label } of current) {
    if (!label || copies.has(label)) continue;
    const name = `${id}-${count++}.jpg`;
    // Without its photo the product still opens, as text.
    await device.savePhoto(label.photo.uri, name).then(() => copies.set(label, name), () => undefined);
  }
  const text = JSON.stringify({
    version: VERSION,
    items: current.map(({ label, absent, ...item }) => ({ ...item, absent: [...absent], label, photo: label && (copies.get(label) ?? null) })),
  });
  // The old list goes only once the new one stands; `loadTrip` takes NEXT when the app was stopped in between.
  const present = device.list();
  if (present.includes(NEXT)) device.remove(NEXT);
  device.write(NEXT, text);
  if (present.includes(FILE)) device.remove(FILE);
  device.move(NEXT, FILE);
  const used = new Set(current.map(({ label }) => label && copies.get(label)));
  present.filter((name) => name !== FILE && name !== NEXT && !used.has(name)).forEach((name) => device.remove(name));
}

/** Brings back today's products after the app was closed. Anything from another day is deleted. Never rejects. */
export async function loadTrip(): Promise<void> {
  const device = files;
  if (!device) return;
  try {
    const stored = JSON.parse(await device.read(FILE) ?? await device.read(NEXT) ?? 'null') as { version: number; items: (TripItem & { photo: string | null; absent: string[] })[] } | null;
    const found = stored?.version === VERSION ? stored.items.filter(isToday).map(({ photo, absent, ...item }): TripItem => {
      const label = item.label && photo ? { ...item.label, photo: { ...item.label.photo, uri: device.uri(photo) } } : null;
      if (label && photo) copies.set(label, photo);
      return { ...item, label, absent: new Set(absent) };
    }) : [];
    const known = new Set(items.map(({ id }) => id));
    publish([...items, ...found.filter(({ id }) => !known.has(id))]);
  } catch {
    // Unreadable: today's list starts empty, and the next scan writes a new file.
  }
}

/** For a day that ends while the app is open. */
export function dropYesterday(): void {
  if (!items.every(isToday)) publish(items.filter(isToday));
}

/** For "Her şeyi sil": also when the list could not be read. Rejects when something stays on the phone. */
export async function eraseTrip(): Promise<void> {
  clearTrip();
  await writing;
  files?.clear();
}

export const tripStored = (): Promise<void> => writing;

export const getTrip = (): readonly TripItem[] => items;

export const holdsPhoto = (uri: string): boolean => items.some(({ label }) => label?.photo.uri === uri);

/** Remembers the open product. Once more for the same one, after a correction for example, takes its own place. */
export function rememberOpen(): TripItem | null {
  const { draft, label, unread, textEdited, absent, tripId, stored, pack, record } = getSession();
  // A product shown from "Dolap" already has a place; a new look at its label has none until the user says "Değiştir".
  if (stored?.opened || !draft.ingredientsText.trim()) return null;
  // The same label read twice is one product, not two rows.
  const before = items.find(({ id }) => id === tripId)
    ?? items.find((other) => tripId === null && !stored && !other.stored && other.draft.ingredientsText.trim() === draft.ingredientsText.trim());
  const item: TripItem = { draft, label, unread, textEdited, absent, stored, pack, record, id: before?.id ?? `trip-${now()}-${count++}`, at: before?.at ?? now() };
  publish(before ? (tripId === null ? [item, ...items.filter((other) => other !== before)] : items.map((other) => (other === before ? item : other))) : [item, ...items.slice(0, LIMIT - 1)]);
  if (tripId !== item.id) updateSession({ tripId: item.id });
  return item;
}

export function removeFromTrip(id: string | null): void {
  if (items.some((item) => item.id === id)) publish(items.filter((item) => item.id !== id));
}

export function clearTrip(): void {
  if (items.length > 0) publish([]);
}

export function useTrip(): readonly TripItem[] {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, getTrip, getTrip);
}
