import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import type { PantryFiles } from '../pantry/pantryStore';
import { type Catalogue, createMatcher, type Matcher } from './catalogue';

const FILE = 'catalogue.json';
const VERSION = 1;
const DAY = 24 * 60 * 60 * 1000;

export interface CatalogueState {
  status: 'empty' | 'loading' | 'ready' | 'error';
  count: number;
  /** When the list was downloaded, in milliseconds. */
  at: number | null;
}

let state: CatalogueState = { status: 'empty', count: 0, at: null };
let matcher: Matcher | null = null;
let listed: Catalogue['products'] = [];
let files: Pick<PantryFiles, 'read' | 'write'> | null = null;
let running: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: Partial<CatalogueState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function use(catalogue: Catalogue, at: number) {
  matcher = createMatcher(catalogue);
  listed = catalogue.products;
  publish({ status: 'ready', count: catalogue.products.length, at });
}

function isCatalogue(value: unknown): value is Catalogue {
  const { products, foods } = (value ?? {}) as Partial<Catalogue>;
  return Array.isArray(products) && Array.isArray(foods) && products.every((row) => Array.isArray(row) && typeof row[0] === 'string');
}

export function connectCatalogue(device: Pick<PantryFiles, 'read' | 'write'> | null): void {
  files = device;
  matcher = null;
  listed = [];
  state = { status: 'empty', count: 0, at: null };
}

async function refresh(client: ApiClient, now: () => number, force: boolean) {
  if (!matcher) {
    try {
      const stored = JSON.parse(await files?.read(FILE) ?? 'null');
      if (stored?.version === VERSION && isCatalogue(stored.catalogue) && typeof stored.at === 'number') use(stored.catalogue, stored.at);
    } catch {
      // Downloaded again below.
    }
  }
  if (!client.getCatalogue || (!force && state.at !== null && now() - state.at < DAY)) return;
  publish({ status: 'loading' });
  try {
    const { products, foods } = await client.getCatalogue();
    const catalogue = { products: products as Catalogue['products'], foods };
    const at = now();
    use(catalogue, at);
    try {
      files?.write(FILE, JSON.stringify({ version: VERSION, at, catalogue }));
    } catch {
      // It holds until the app is closed.
    }
  } catch {
    // The old list is still right for almost every product.
    publish({ status: matcher && !force ? 'ready' : 'error' });
  }
}

/** Reads the list on the phone and downloads a new one once a day. Never rejects; without a list the service is asked. */
export function loadCatalogue({ client = api, now = Date.now, force = false }: { client?: ApiClient; now?: () => number; force?: boolean } = {}): Promise<void> {
  running ??= refresh(client, now, force).finally(() => { running = null; });
  return running;
}

/** Now, and each time the user comes back: at the start there may have been no connection, and an app stays open for days. */
export function keepCatalogue(client: ApiClient = api): () => void {
  void loadCatalogue({ client });
  const subscription = AppState.addEventListener('change', (next) => {
    if (next === 'active') void loadCatalogue({ client });
  });
  return () => subscription.remove();
}

/** Null while there is no list on the phone. */
export const getMatcher = () => matcher;

/** The name behind a barcode, without the network. */
export function nameOf(barcode: string): { name: string | null; brand: string | null } | null {
  const bare = (code: string) => code.replace(/^0+/, '');
  const row = listed.find(([code]) => bare(code) === bare(barcode));
  return row ? { name: row[1], brand: row[2] } : null;
}

export function useCatalogue(): CatalogueState {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, () => state, () => state);
}
