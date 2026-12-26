import { useSyncExternalStore } from 'react';
import { getSession } from '../../state/session';
import type { NewProduct, Pantry, PantryState } from './pantryStore';

let current: Pantry | null = null;

/** Called once at startup with the phone's files, and in tests with files in memory. */
export function connectPantry(pantry: Pantry): void {
  current = pantry;
}

export function getPantry(): Pantry {
  if (!current) throw new Error('The pantry is not connected.');
  return current;
}

export function usePantry(): PantryState {
  const { subscribe, get } = getPantry();
  return useSyncExternalStore(subscribe, get, get);
}

/** What of the open product is kept. Numbers read from the photo but not confirmed are not in the draft, so not here. */
export function openProductFields(): Omit<NewProduct, 'name' | 'shelf'> {
  const { draft, unread, label } = getSession();
  return { ...draft, complete: !unread, photoUri: label?.photo.uri };
}

/** Puts the open product in the place of the stored one it was opened from. */
export function updateStored(): Promise<void> {
  const { stored } = getSession();
  if (!stored) return Promise.reject(new Error('Nothing to update.'));
  // Correcting a stored product at home is not looking at the label again, so its date stays.
  return getPantry().update(stored.id, { ...openProductFields(), ...(stored.opened ? {} : { checkedAt: Date.now() }) });
}
