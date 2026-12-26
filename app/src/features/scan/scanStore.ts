import { useSyncExternalStore } from 'react';
import type { ScanResult } from './types';

// Memory only: a scanned product is gone when the app closes, unless the user saves it.
let scan: ScanResult | null = null;
const listeners = new Set<() => void>();

export const getScan = (): ScanResult | null => scan;

export function setScan(result: ScanResult | null): void {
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
