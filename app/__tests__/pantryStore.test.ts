import { createPantry, isOld, daysSince, type NewProduct } from '../src/features/pantry/pantryStore';
import { memoryFiles } from './memoryPantryFiles';

const product: NewProduct = {
  name: 'Kakaolu gofret', shelf: 'buy', ingredientsText: 'Buğday unu,\nşeker', basis: 'per_100g', nutrition: { sugars_g: '48' },
  complete: true, photoUri: 'file:///cache/scan.jpg',
};
const day = 86_400_000;

describe('keeping products on the phone', () => {
  it('keeps name, shelf, date, text, confirmed numbers, completeness and a copy of the photo, and no result', async () => {
    const { api, files } = memoryFiles();
    const first = createPantry(api, () => 1000);
    await first.load();
    await first.add({ ...product, complete: false });

    const reopened = createPantry(api);
    await reopened.load();
    const [saved] = reopened.get().products;
    expect(saved).toMatchObject({
      name: 'Kakaolu gofret', shelf: 'buy', checkedAt: 1000, ingredientsText: 'Buğday unu,\nşeker', basis: 'per_100g',
      nutrition: { sugars_g: '48' }, complete: false,
    });
    expect(files.get(saved.photo!)).toBe('copy of file:///cache/scan.jpg');
    // The app's folder can move with an update, so only the file name may be stored.
    expect(files.get('pantry.json')).not.toMatch(/file:|outcome|NOT_SUITABLE|Uygun/);
    expect(JSON.parse(files.get('pantry.json')!).version).toBe(1);
  });

  it('keeps the newest first, and every one of several quick changes', async () => {
    const { api } = memoryFiles();
    const pantry = createPantry(api);
    await Promise.all([pantry.load(), pantry.add({ ...product, name: 'A' }), pantry.add({ ...product, name: 'B' })]);
    expect(pantry.get().products.map(({ name }) => name)).toEqual(['B', 'A']);
    expect(new Set(pantry.get().products.map(({ id }) => id)).size).toBe(2);
  });

  it('does not show the front of another pack after the product was replaced', async () => {
    const pantry = createPantry(memoryFiles().api);
    const { id } = await pantry.add({ ...product, barcode: '1', picture: 'data:image/jpeg;base64,AA' });
    await pantry.update(id, { barcode: '1', ingredientsText: 'Pirinç' });
    expect(pantry.get().products[0].picture).toBe('data:image/jpeg;base64,AA');
    await pantry.update(id, { barcode: '2' });
    expect(pantry.get().products[0]).toMatchObject({ barcode: '2', picture: undefined });
  });

  it('updates in place, replaces the photo copy and moves shelves', async () => {
    const { api, files } = memoryFiles();
    const pantry = createPantry(api);
    await pantry.load();
    const { id, photo } = await pantry.add(product);
    await pantry.update(id, { shelf: 'avoid' });
    expect(pantry.get().products[0]).toMatchObject({ id, shelf: 'avoid', photo });
    await pantry.update(id, { ingredientsText: 'Pirinç', photoUri: 'file:///cache/new.jpg' });
    const [updated] = pantry.get().products;
    expect(updated).toMatchObject({ id, name: 'Kakaolu gofret', ingredientsText: 'Pirinç' });
    expect(files.has(photo!)).toBe(false);
    expect(files.get(updated.photo!)).toBe('copy of file:///cache/new.jpg');
  });

  it('removes a product with its photo, and everything on request', async () => {
    const { api, files } = memoryFiles();
    const pantry = createPantry(api);
    await pantry.load();
    const { id } = await pantry.add(product);
    await pantry.add(product);
    await pantry.remove(id);
    expect(pantry.get().products).toHaveLength(1);
    expect(files.size).toBe(2);
    await pantry.erase();
    expect(files.size).toBe(0);
    expect(pantry.get().products).toEqual([]);
  });

  it('saves the product even when the photo cannot be copied', async () => {
    const { api } = memoryFiles();
    const pantry = createPantry({ ...api, savePhoto: () => Promise.reject(new Error('gone')) });
    await pantry.load();
    expect((await pantry.add(product)).photo).toBeNull();
    expect(pantry.get().products).toHaveLength(1);
  });
});

describe('damaged and interrupted storage', () => {
  async function filled() {
    const memory = memoryFiles();
    const pantry = createPantry(memory.api);
    await pantry.load();
    await pantry.add({ ...product, name: 'eski' });
    return memory;
  }

  it.each([1, 2, 3, 4, 5])('stopping at change %i of a save leaves the old or the new list, never none', async (failAt) => {
    const { api, control } = await filled();
    control.changes = 0;
    control.failAt = failAt;
    await createPantry(api).add({ ...product, name: 'yeni' }).catch(() => undefined);
    control.failAt = Infinity;
    const reopened = createPantry(api);
    await reopened.load();
    const names = reopened.get().products.map(({ name }) => name);
    expect(names).toContain('eski');
    // And it can be written again afterwards.
    await reopened.add({ ...product, name: 'sonra' });
    const again = createPantry(api);
    await again.load();
    expect(again.get().products.map(({ name }) => name)).toEqual(['sonra', ...names]);
  });

  it('a failed save reports the failure and does not show the product as saved', async () => {
    const { api, control } = await filled();
    const pantry = createPantry(api);
    await pantry.load();
    control.changes = 0;
    control.failAt = 1;
    await expect(pantry.add(product)).rejects.toThrow();
    expect(pantry.get().products).toHaveLength(1);
  });

  it.each([1, 2, 3])('a save that failed at change %i does not come back later', async (failAt) => {
    const { api, control, files } = await filled();
    const pantry = createPantry(api);
    await pantry.load();
    Object.assign(control, { changes: 0, failAt, once: true });
    const { photoUri: _, ...withoutPhoto } = product;
    await expect(pantry.add({ ...withoutPhoto, name: 'olmadı' })).rejects.toThrow();
    const reopened = createPantry(api);
    await reopened.load();
    expect(reopened.get().products.map(({ name }) => name)).toEqual(['eski']);
    await pantry.add({ ...product, name: 'oldu' });
    const again = createPantry(api);
    await again.load();
    expect(again.get().products.map(({ name }) => name)).toEqual(['oldu', 'eski']);
    for (const { photo } of again.get().products) expect(files.has(photo!)).toBe(true);
  });

  it('a list that did survive a failed save still has its photos', async () => {
    const { api, control, files } = await filled();
    Object.assign(control, { changes: 0, failAt: 4 });
    await createPantry(api).add({ ...product, name: 'yeni' }).catch(() => undefined);
    control.failAt = Infinity;
    const reopened = createPantry(api);
    await reopened.load();
    for (const { photo } of reopened.get().products) expect(files.has(photo!)).toBe(true);
  });

  it('skips only the damaged record', async () => {
    const { api, files } = await filled();
    const stored = JSON.parse(files.get('pantry.json')!);
    const good = stored.products[0];
    stored.products.push(null, 5, { ...good, id: 'x', shelf: 'fridge' }, { ...good, id: 'y', ingredientsText: undefined },
      { ...good, id: 'z', complete: 'yes' }, { ...good, id: 'w', photo: '../secret' }, { ...good, id: 'q', nutrition: { sugars_g: 4 } });
    files.set('pantry.json', JSON.stringify(stored));
    const pantry = createPantry(api);
    await pantry.load();
    expect(pantry.get()).toMatchObject({ status: 'ready' });
    expect(pantry.get().products.map(({ id }) => id)).toEqual([good.id]);
  });

  it('opens empty when the whole file is unreadable, and keeps the photos and the file', async () => {
    const { api, files } = await filled();
    files.set('pantry.json', '{broken');
    const before = files.size;
    const pantry = createPantry(api);
    await pantry.load();
    expect(pantry.get()).toEqual({ status: 'ready', products: [] });
    expect(files.size).toBe(before);
  });

  it('never writes over a list from a newer version of the app', async () => {
    const { api, files } = await filled();
    const newer = JSON.stringify({ version: 2, products: [] });
    files.set('pantry.json', newer);
    const pantry = createPantry(api);
    await pantry.load();
    expect(pantry.get().status).toBe('error');
    await expect(pantry.add(product)).rejects.toThrow();
    expect(files.get('pantry.json')).toBe(newer);
  });

  it('clears photo copies no product uses', async () => {
    const { api, files } = await filled();
    files.set('left-over.jpg', 'x');
    await createPantry(api).load();
    expect(files.has('left-over.jpg')).toBe(false);
    expect(files.size).toBe(2);
  });
});

it('calls a label old from sixty days on', () => {
  const now = 200 * day;
  expect(daysSince(now - 59 * day, now)).toBe(59);
  expect(isOld({ checkedAt: now - 59 * day }, now)).toBe(false);
  expect(isOld({ checkedAt: now - 60 * day }, now)).toBe(true);
  expect(daysSince(now + day, now)).toBe(0);
});
