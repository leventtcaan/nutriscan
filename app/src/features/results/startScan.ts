import { router } from 'expo-router';
import { replaceStored } from '../../state/session';
import { startWithoutPhoto } from './photo';

/** From here it is always another product, whatever was open before. */
export function scanNew(): void {
  replaceStored(null);
  router.push('/scan');
}

export function typeNew(): void {
  replaceStored(null);
  startWithoutPhoto();
  router.push('/review');
}
