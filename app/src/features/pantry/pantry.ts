import { useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { t } from '../../i18n';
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
  const { draft, unread, label, pack } = getSession();
  return { ...draft, complete: !unread, photoUri: label?.photo.uri, ...(pack && { barcode: pack.barcode, ...(pack.picture && { picture: pack.picture }) }) };
}

/** Puts the open product in the place of the stored one it was opened from. */
export function updateStored(): Promise<void> {
  const { stored } = getSession();
  if (!stored) return Promise.reject(new Error('Nothing to update.'));
  const { photoUri, ...fields } = openProductFields();
  // Correcting a stored product at home is not looking at the label again, so its date and photo stay. After a new look
  // the old photo would show another label than the text.
  return getPantry().update(stored.id, stored.opened ? fields : { ...fields, checkedAt: Date.now(), photoUri: photoUri ?? null });
}

export function confirmReplacement(name: string, keepNew: () => void, replace: () => void): void {
  Alert.alert(t('save.replaceTitle', { name }), t('save.replaceBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('save.keepNew'), onPress: keepNew },
    { text: t('save.replace'), style: 'destructive', onPress: replace },
  ]);
}
