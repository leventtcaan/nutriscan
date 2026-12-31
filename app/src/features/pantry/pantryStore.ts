import type { Basis, Draft } from '../../state/session';

/** `buy` is shown as "Favoriler"; `seen` was kept once and is on neither list any more. */
export type Shelf = 'buy' | 'avoid' | 'seen';

/** What the user chose to keep. No result: rules and the person's conditions change, so opening one asks again. */
export interface Product {
  id: string;
  name: string;
  shelf: Shelf;
  /** When the label itself was last looked at. */
  checkedAt: number;
  ingredientsText: string;
  basis: Basis;
  nutrition: Draft['nutrition'];
  /** False when part of the label could not be read; such a product must not read as "Engel bulunmadı" later either. */
  complete: boolean;
  /** File name of the photo copy. Not a path: the app's folder can move with an update. */
  photo: string | null;
  /** Opens it again when the camera sees the same pack. */
  barcode?: string;
  /** The front of the pack from the product data, shown instead of the photographed label. */
  picture?: string;
}

export type NewProduct = Omit<Product, 'id' | 'checkedAt' | 'photo'> & { photoUri?: string };
/** `photoUri: null` removes the photo; without the key it stays. */
export type ProductPatch = Partial<Omit<Product, 'id' | 'photo'>> & { photoUri?: string | null };

/** The app's own folder. Everything here is addressed by file name. */
export interface PantryFiles {
  list(): string[];
  /** Null when there is no such file. */
  read(name: string): Promise<string | null>;
  write(name: string, text: string): void;
  /** Fails when `to` exists. */
  move(from: string, to: string): void;
  remove(name: string): void;
  /** Puts a small copy of the photo into the folder. */
  savePhoto(uri: string, name: string): Promise<void>;
  uri(name: string): string;
  clear(): void;
}

export interface PantryState {
  status: 'loading' | 'ready' | 'error';
  products: Product[];
}

const VERSION = 1;
const CURRENT = 'pantry.json';
const NEXT = 'pantry.next.json';
const PREVIOUS = 'pantry.previous.json';
const DAY = 86_400_000;
const OLD_AFTER_DAYS = 60;

export function daysSince(time: number, now = Date.now()): number {
  return Math.max(0, Math.floor((now - time) / DAY));
}

export function isOld({ checkedAt }: Pick<Product, 'checkedAt'>, now = Date.now()): boolean {
  return daysSince(checkedAt, now) >= OLD_AFTER_DAYS;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isProduct(value: unknown): value is Product {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string'
    && (value.shelf === 'buy' || value.shelf === 'avoid' || value.shelf === 'seen')
    && typeof value.checkedAt === 'number' && Number.isFinite(value.checkedAt)
    && typeof value.ingredientsText === 'string' && (value.basis === 'per_100g' || value.basis === 'per_100ml')
    && isRecord(value.nutrition) && Object.values(value.nutrition).every((amount) => typeof amount === 'string')
    && typeof value.complete === 'boolean' && (value.barcode === undefined || typeof value.barcode === 'string')
    && (value.picture === undefined || (typeof value.picture === 'string' && value.picture.startsWith('data:image/')))
    && (value.photo === null || (typeof value.photo === 'string' && /^[\w-]+\.jpg$/.test(value.photo)));
}

class NewerVersionError extends Error {}

function parse(text: string | null): Product[] | null {
  if (text === null) return null;
  let stored: unknown;
  try {
    stored = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(stored)) return null;
  if (typeof stored.version === 'number' && stored.version > VERSION) throw new NewerVersionError();
  return stored.version === VERSION && Array.isArray(stored.products) ? stored.products.filter(isProduct) : null;
}

export type Pantry = ReturnType<typeof createPantry>;

export function createPantry(files: PantryFiles, now: () => number = Date.now) {
  let state: PantryState = { status: 'loading', products: [] };
  const listeners = new Set<() => void>();
  let queue: Promise<unknown> = Promise.resolve();
  let count = 0;

  function publish(next: PantryState) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  /** One change at a time, so two quick taps cannot overwrite each other. */
  function inOrder<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.catch(() => undefined);
    return result;
  }

  function removeIfThere(name: string) {
    if (files.list().includes(name)) files.remove(name);
  }

  async function read() {
    // A save writes NEXT in full, sets CURRENT aside, then puts NEXT in its place. When CURRENT is missing the app was
    // stopped between the last two steps, and NEXT is complete.
    const current = await files.read(CURRENT);
    let products = parse(current);
    for (const name of [NEXT, PREVIOUS]) products ??= parse(await files.read(name));
    const known = products !== null;
    publish({ status: 'ready', products: products ?? [] });
    if (!known) return;
    const used = new Set(products?.map(({ photo }) => photo));
    try {
      files.list().filter((name) => name.endsWith('.jpg') && !used.has(name)).forEach((name) => files.remove(name));
    } catch {
      // Only tidying up; the next start tries again.
    }
  }

  async function ready() {
    if (state.status === 'ready') return;
    try {
      await read();
    } catch (error) {
      publish({ status: 'error', products: [] });
      throw error;
    }
  }

  function save(products: Product[]) {
    const text = JSON.stringify({ version: VERSION, products });
    const present = files.list();
    if (present.includes(CURRENT)) {
      removeIfThere(NEXT);
      files.write(NEXT, text);
      removeIfThere(PREVIOUS);
      files.move(CURRENT, PREVIOUS);
    } else {
      // Recovering: NEXT or PREVIOUS may hold the only good copy, so it stays until the new file stands.
      if (present.includes(NEXT)) {
        removeIfThere(PREVIOUS);
        files.move(NEXT, PREVIOUS);
      }
      files.write(NEXT, text);
    }
    try {
      files.move(NEXT, CURRENT);
    } catch (error) {
      // The user is told it failed, so the old list goes back; otherwise NEXT would be taken for it at the next start.
      if (files.list().includes(PREVIOUS)) {
        removeIfThere(NEXT);
        files.move(PREVIOUS, CURRENT);
      }
      throw error;
    }
    publish({ status: 'ready', products });
    try {
      removeIfThere(PREVIOUS);
    } catch {
      // The new list already stands; the leftover goes with the next save.
    }
  }

  async function copyPhoto(id: string, uri: string): Promise<string | null> {
    const name = `${id}-${now()}-${count++}.jpg`;
    try {
      await files.savePhoto(uri, name);
      return name;
    } catch {
      // The label's text is what matters; without a picture the shelf shows the name.
      return null;
    }
  }

  function dropPhoto(name: string | null) {
    try {
      if (name) removeIfThere(name);
    } catch {
      // Unused copies are cleared at the next start.
    }
  }

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Never rejects; a list that cannot be opened shows as `error`. */
    load: () => inOrder(ready).catch(() => undefined),
    add: ({ photoUri, ...fields }: NewProduct) => inOrder(async () => {
      await ready();
      const id = `${now()}-${count++}`;
      const product: Product = { ...fields, id, checkedAt: now(), photo: photoUri ? await copyPhoto(id, photoUri) : null };
      // After a failure the photo stays: the next start keeps it if the list has it, and clears it if not.
      save([product, ...state.products]);
      return product;
    }),
    update: (id: string, { photoUri, ...patch }: ProductPatch) => inOrder(async () => {
      await ready();
      const before = state.products.find((product) => product.id === id);
      if (!before) throw new Error('No such product.');
      // When the new photo cannot be copied there is none: the old one would show another label than the text.
      const photo = photoUri === undefined ? before.photo : photoUri && await copyPhoto(id, photoUri);
      // The front belongs to a barcode; beside another one it would show the wrong pack.
      const picture = patch.barcode && patch.barcode !== before.barcode ? patch.picture : patch.picture ?? before.picture;
      save(state.products.map((product) => (product.id === id ? { ...product, ...patch, picture, photo } : product)));
      if (photo !== before.photo) dropPhoto(before.photo);
    }),
    remove: (id: string) => inOrder(async () => {
      await ready();
      const gone = state.products.find((product) => product.id === id);
      save(state.products.filter((product) => product.id !== id));
      dropPhoto(gone?.photo ?? null);
    }),
    erase: () => inOrder(async () => {
      files.clear();
      publish({ status: 'ready', products: [] });
    }),
    photoUri: ({ photo }: Pick<Product, 'photo'>) => (photo ? files.uri(photo) : null),
  };
}
