import { useSyncExternalStore } from 'react';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { getSession, resetSession, startFromLabel, startFromProduct, startFromTrip, startManual, updateSession, useSession } from '../../state/session';
import { clearTrip, type TripItem } from '../../state/trip';
import type { Box, LocateText, ScannedLabel, ScanResult } from '../scan/types';

/** What the screens need from the scan feature; the same signatures as `features/scan/scanStore.ts` plus `locateText`. */
export interface ScanSource {
  useScan(): ScanResult | null;
  getScan(): ScanResult | null;
  setScan(result: ScanResult): void;
  clearScan(): void;
  locateText: LocateText;
}

/** In-memory stand-in used until `connectScan` is called with the real store, and in tests. */
export function createMemoryScan(locateText: LocateText = () => []): ScanSource {
  let current: ScanResult | null = null;
  const listeners = new Set<() => void>();
  function put(next: ScanResult | null) {
    current = next;
    listeners.forEach((listener) => listener());
  }
  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }
  const getScan = () => current;
  return {
    useScan: () => useSyncExternalStore(subscribe, getScan, getScan),
    getScan,
    setScan: put,
    clearScan: () => put(null),
    locateText,
  };
}

let source: ScanSource = createMemoryScan();

/** Called once at startup, before any screen renders. */
export function connectScan(next: ScanSource): void {
  source = next;
}

/** Takes over a scan that has not been used yet; safe to call again. */
export function adoptScan(): void {
  const scan = source.getScan();
  if (scan?.kind === 'label') startFromLabel(scan.label);
}

/** Starts an empty product typed by hand and lets go of the photo. */
export function startWithoutPhoto(): void {
  source.clearScan();
  startManual();
}

/** Shows a product kept in "Dolap". The last scan is let go, or it would take the product's place. */
export function openStored(product: Parameters<typeof startFromProduct>[0]): void {
  source.clearScan();
  startFromProduct(product);
}

/** Shows a product that has no photo of its own. */
export function openWithoutPhoto(start: () => void): void {
  source.clearScan();
  start();
}

/** Opens a product looked at earlier today, with its photo. */
export function openFromTrip(item: TripItem, client: ApiClient = api): void {
  // The session first: the store then sees which photo is still needed.
  startFromTrip(item);
  if (item.label) source.setScan({ kind: 'label', label: item.label });
  else source.clearScan();
  // Kept by a version that did not know which part of a record is the list.
  if (item.record && item.record.shown_text === undefined) {
    const { barcode } = item.record;
    void client.findProducts?.({ barcode }).then(([record]) => {
      if (record && getSession().record?.barcode === barcode) updateSession({ record });
    }).catch(() => undefined);
  }
}

export function forgetEverything(): void {
  source.clearScan();
  resetSession();
  clearTrip();
}

/** The label whose photo can be shown; null once the text was changed by hand, because the marks would no longer fit. */
export function usePhotoLabel(): ScannedLabel | null {
  const scan = source.useScan();
  const { label, textEdited } = useSession();
  return label && !textEdited && scan?.kind === 'label' && scan.label === label ? label : null;
}

export function locate(label: ScannedLabel, text: string): Box[] {
  return source.locateText(label, text);
}
