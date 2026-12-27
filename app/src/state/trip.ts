import { useSyncExternalStore } from 'react';
import { getSession, type Session, updateSession } from './session';

/** What it takes to open a product again exactly as it was left, corrections included. */
type Open = Pick<Session, 'draft' | 'label' | 'unread' | 'textEdited' | 'absent'>;

export interface TripItem extends Open {
  id: string;
}

/**
 * Everything looked at since the app was opened and not put into "Dolap" yet, newest first. Memory only: people scan
 * several packs in a row and decide afterwards, but the app promises that nothing is kept on the phone unasked.
 */
let items: readonly TripItem[] = [];
let count = 0;
let forget: (photoUri: string) => void = () => {};
const listeners = new Set<() => void>();
const LIMIT = 30;

function publish(next: readonly TripItem[]) {
  items = next;
  listeners.forEach((listener) => listener());
}

/** Called once at startup: what to do with a photo that no product needs any more. */
export function onPhotoUnused(handler: (photoUri: string) => void): void {
  forget = handler;
}

export const getTrip = (): readonly TripItem[] => items;

export const holdsPhoto = (uri: string): boolean => items.some(({ label }) => label?.photo.uri === uri);

/** Remembers the open product. Once more for the same one, after a correction for example, takes its own place. */
export function rememberOpen(): TripItem | null {
  const { draft, label, unread, textEdited, absent, tripId, stored } = getSession();
  // A product from "Dolap" already has a place.
  if (stored || !draft.ingredientsText.trim()) return null;
  const open = { draft, label, unread, textEdited, absent };
  if (tripId && items.some(({ id }) => id === tripId)) {
    const before = items.find(({ id }) => id === tripId)!;
    const item = { ...open, id: tripId };
    publish(items.map((other) => (other.id === tripId ? item : other)));
    drop(before);
    return item;
  }
  const id = `trip-${count++}`;
  const gone = items.slice(LIMIT - 1);
  publish([{ ...open, id }, ...items.slice(0, LIMIT - 1)]);
  gone.forEach(drop);
  updateSession({ tripId: id });
  return items[0];
}

function drop({ label }: TripItem) {
  const uri = label?.photo.uri;
  if (uri && !holdsPhoto(uri) && getSession().label?.photo.uri !== uri) forget(uri);
}

export function removeFromTrip(id: string | null): void {
  const gone = items.find((item) => item.id === id);
  if (!gone) return;
  publish(items.filter((item) => item !== gone));
  drop(gone);
}

export function clearTrip(): void {
  const gone = items;
  if (gone.length === 0) return;
  publish([]);
  gone.forEach(drop);
}

export function useTrip(): readonly TripItem[] {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, getTrip, getTrip);
}
