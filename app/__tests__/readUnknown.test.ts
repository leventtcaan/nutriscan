import type { ApiClient } from '../src/api/client';
import { createHttpClient } from '../src/api/http';
import type { ReadPack } from '../src/api/types';
import { connectPantry } from '../src/features/pantry/pantry';
import { createPantry } from '../src/features/pantry/pantryStore';
import { saysMore } from '../src/features/products/catalogue';
import { connectCatalogue, loadCatalogue } from '../src/features/products/catalogueStore';
import { copiesOf, readUnknown } from '../src/features/products/readUnknown';
import { memoryFiles } from './memoryPantryFiles';

const mockCopies = jest.fn();
jest.mock('../modules/label-ocr', () => ({ makeCopies: (...all: unknown[]) => mockCopies(...all) }));
const mockSteps: object[] = [];
const mockOpened = jest.fn();
const mockDelete = jest.fn();
let mockSaved = 'QUJD';
let mockSize = { width: 3000, height: 4000 };
let mockBusy = 0;
let mockMostBusy = 0;
/** Like the phone: a file is opened by the image queue the whole app shares, a picture already in memory is not. */
const mockContext = (source: unknown) => {
  if (typeof source === 'string') mockOpened(source);
  const context = {
    crop: (crop: object) => { mockSteps.push({ crop }); return context; },
    resize: (resize: object) => { mockSteps.push({ resize }); return context; },
    renderAsync: async () => {
      mockMostBusy = Math.max(mockMostBusy, ++mockBusy);
      await Promise.resolve();
      mockBusy--;
      return { ...mockSize, saveAsync: async () => ({ uri: 'file:///cache/x.jpg', base64: mockSaved }), release: jest.fn() };
    },
    release: jest.fn(),
  };
  return context;
};
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: (source: unknown) => mockContext(source) }, SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('expo-file-system', () => ({ File: jest.fn(() => ({ delete: mockDelete })) }));

const read: ReadPack = {
  barcode: null, name: 'Sütlü gofret', brand: 'Deneme', ingredients_text: 'Şeker, süt tozu.', from_photo: true, name_foods: 'gofret, süt',
  label: { seen_on: '2026-12-29', source: 'paket-okuma', url: null },
};
const copies = async (_uri: string, _front?: boolean) => ({ photos: ['QUJD'], picture: 'data:image/jpeg;base64,QUJD' });
const client = (over: Partial<ApiClient> = {}) => ({ readPack: jest.fn().mockResolvedValue(read), findProducts: jest.fn().mockResolvedValue([]), ...over }) as unknown as ApiClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockSteps.length = 0;
  mockCopies.mockReset().mockResolvedValue(null);
  mockMostBusy = 0;
  mockSaved = 'QUJD';
  mockSize = { width: 3000, height: 4000 };
  connectPantry(createPantry(memoryFiles().api));
});

it('leaves out the sister of the pack it read, and keeps a record that only says more', async () => {
  const recorded = (barcode: string, name: string) => ({ ...read, barcode, name, from_photo: false, label: { seen_on: '2026-01-02', source: 'off-turkiye', url: null } });
  const pack = { ...read, name: 'Minik Kakaolu Kek', ingredients_text: null, name_foods: 'kek, kakao' };
  const findProducts = jest.fn().mockResolvedValue([recorded('8690000000017', 'Deneme Minik Meyveli Kek 35 G'), recorded('8690000000024', 'Deneme Minik Kakaolu Fındıklı Kek')]);
  const found = await readUnknown('file:///a.jpg', { front: true }, client({ readPack: jest.fn().mockResolvedValue(pack), findProducts }), copies);
  expect(found.map(({ name }) => name)).toEqual(['Deneme Minik Kakaolu Fındıklı Kek', 'Minik Kakaolu Kek']);
});

it('sends the photo and the barcode, nothing about a person, and keeps the picture on the phone', async () => {
  const api = client();
  const [found] = await readUnknown('file:///a.jpg', { barcode: '8690000000017' }, api, copies);
  expect(jest.mocked(api.readPack!).mock.calls).toEqual([[{ photos: ['QUJD'], barcode: '8690000000017' }]]);
  expect(found).toMatchObject({ name: 'Sütlü gofret', picture: 'data:image/jpeg;base64,QUJD', found: { in: 'record', record: { from_photo: true, barcode: '' } } });
});

describe('a front that names a recorded product', () => {
  const recorded = { ...read, barcode: '8690000000024', name: 'Deneme sütlü gofret', from_photo: false, label: { seen_on: '2024-01-01', source: 'off-turkiye', url: 'https://example.org' } };
  const api = () => client({ readPack: jest.fn().mockResolvedValue({ ...read, ingredients_text: null }), findProducts: jest.fn().mockResolvedValue([recorded]) });

  it('gives it first, and what was read as the last choice', async () => {
    expect(await readUnknown('file:///a.jpg', {}, api(), copies)).toMatchObject([{ barcode: '8690000000024' }, { barcode: '', name: 'Sütlü gofret' }]);
  });

  it('opens a sure one by itself only when the pack says nothing more than its record', async () => {
    expect(saysMore('Laktozsuz Süt', 'Sütaş Süt')).toBe(true);
    expect(saysMore('Şekersiz bisküvi', 'Şekerli bisküvi')).toBe(true);
    expect(saysMore('Yoğurt ve Mevsim Yeşillikli', "Lay's Yoğurtlu Mevsim Yeşillikleri")).toBe(false);
    connectCatalogue(null);
    await loadCatalogue({ client: { getCatalogue: async () => ({ products: [['8690000000024', 'Sütlü gofret', 'Deneme'], ['8690000000031', 'Kakao', 'Başka']], foods: ['sutlu'] }) } as unknown as ApiClient });
    expect(await readUnknown('file:///a.jpg', {}, api(), copies)).toMatchObject([{ barcode: '8690000000024' }]);
    const more = client({ ...api(), readPack: jest.fn().mockResolvedValue({ ...read, name: 'Glutensiz sütlü gofret', ingredients_text: null }) });
    expect(await readUnknown('file:///a.jpg', {}, more, copies)).toMatchObject([{ barcode: '8690000000024' }, { name: 'Glutensiz sütlü gofret', read: true }]);
    const other = client({ ...api(), readPack: jest.fn().mockResolvedValue({ ...read, brand: 'Bambaşka', ingredients_text: null }) });
    expect(await readUnknown('file:///a.jpg', {}, other, copies)).toHaveLength(2);
    connectCatalogue(null);
  });

  it('leaves out what the user turned down', async () => {
    expect(await readUnknown('file:///a.jpg', { not: new Set(['8690000000024']) }, api(), copies)).toMatchObject([{ barcode: '' }]);
  });

  it('takes one photo for a front, all of them for small print', async () => {
    const make = jest.fn(copies);
    await readUnknown('file:///a.jpg', { front: true }, api(), make);
    await readUnknown('file:///a.jpg', {}, api(), make);
    expect(make.mock.calls).toEqual([['file:///a.jpg', true], ['file:///a.jpg', false]]);
    mockCopies.mockResolvedValue({ jpegs: ['whole'], width: 3000, height: 4000 });
    expect((await copiesOf('file:///a.jpg', true)).photos).toEqual(['whole']);
  });
});

it('gives nothing when it is off, fails, or sees no product', async () => {
  for (const readPack of [undefined, jest.fn().mockRejectedValue(new Error('x')), jest.fn().mockResolvedValue(null)]) {
    expect(await readUnknown('file:///a.jpg', {}, client({ readPack }), copies)).toEqual([]);
  }
  expect(await readUnknown('file:///a.jpg', {}, client(), async () => { throw new Error('x'); })).toEqual([]);
});

it('makes a whole and four close-ups of a large photo, one of a small one, and leaves no file behind', async () => {
  expect((await copiesOf('file:///a.jpg')).photos).toHaveLength(5);
  expect(mockSteps.filter((step) => 'crop' in step)).toEqual([
    { crop: { originX: 0, originY: 0, width: 1650, height: 2200 } }, { crop: { originX: 1350, originY: 0, width: 1650, height: 2200 } },
    { crop: { originX: 0, originY: 1800, width: 1650, height: 2200 } }, { crop: { originX: 1350, originY: 1800, width: 1650, height: 2200 } }]);
  expect(mockDelete).toHaveBeenCalledTimes(6);
  mockSize = { width: 900, height: 700 };
  expect((await copiesOf('file:///a.jpg')).photos).toHaveLength(1);
  mockSize = { width: 3000, height: 4000 };
  mockSaved = 'a'.repeat(900_000);
  expect((await copiesOf('file:///a.jpg')).photos).toHaveLength(1);
});

it('lets our own reader make the copies where it can', async () => {
  mockCopies.mockImplementation(async (_uri, side, share) => ({ jpegs: share < 1 ? ['a', 'b', 'c', 'd'] : [`whole ${side}`], width: 3000, height: 4000 }));
  expect(await copiesOf('file:///a.jpg')).toEqual({ photos: ['whole 1600', 'a', 'b', 'c', 'd'], picture: 'data:image/jpeg;base64,whole 320' });
  mockCopies.mockImplementation(async (_uri, side) => ({ jpegs: [`whole ${side}`], width: 900, height: 700 }));
  expect((await copiesOf('file:///a.jpg')).photos).toEqual(['whole 1600']);
  expect(mockOpened).not.toHaveBeenCalled();
});

it('opens a large photo once and makes its copies one after the other', async () => {
  await copiesOf('file:///a.jpg');
  expect(mockOpened).toHaveBeenCalledTimes(1);
  expect(mockMostBusy).toBe(1);
});

it('gives up when the phone never finishes the copies, and then sends nothing', async () => {
  jest.useFakeTimers();
  try {
    const api = client();
    let finish: (made: Awaited<ReturnType<typeof copies>>) => void = () => undefined;
    const answer = readUnknown('file:///a.jpg', {}, api, () => new Promise((done) => { finish = done; }));
    await jest.advanceTimersByTimeAsync(31_000);
    await expect(Promise.race([answer, Promise.resolve('still waiting')])).resolves.toEqual([]);
    finish(await copies('file:///a.jpg'));
    await jest.advanceTimersByTimeAsync(1_000);
    expect(api.readPack).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

it('accepts only an answer that fits the contract', async () => {
  const answer = (body: unknown) => createHttpClient({ baseUrl: 'https://x.test', fetchImpl: async () => new Response(JSON.stringify(body), { status: 200 }) }).readPack!({ photos: ['a'] });
  expect(await answer({ product: read })).toEqual(read);
  expect(await answer({ product: null })).toBeNull();
  await expect(answer({ product: { ...read, name: 7 } })).rejects.toThrow();
  await expect(answer({})).rejects.toThrow();
});
