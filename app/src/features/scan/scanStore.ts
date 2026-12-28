import { useSyncExternalStore } from 'react';
import { forgetPhoto } from '../../../modules/label-ocr';
import { holdsPhoto } from '../../state/trip';
import type { ScanResult } from './types';

// Memory only: a scanned product is gone when the app closes, unless the user saves it.
let scan: ScanResult | null = null;
const listeners = new Set<() => void>();

export const getScan = (): ScanResult | null => scan;

export function setScan(result: ScanResult | null): void {
  const [before, after] = [scan, result].map((entry) => (entry?.kind === 'label' ? entry.label.photo.uri : null));
  if (before && before !== after && !holdsPhoto(before)) forgetPhoto(before);
  scan = result;
  listeners.forEach((listener) => listener());
}

export const clearScan = (): void => setScan(null);

export function useScan(): ScanResult | null {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getScan, getScan);
}
