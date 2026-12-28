import { Image } from 'react-native';
import type { ApiClient } from '../src/api/client';
import { createHttpClient } from '../src/api/http';
import type { ReadPack } from '../src/api/types';
import { connectPantry } from '../src/features/pantry/pantry';
import { createPantry } from '../src/features/pantry/pantryStore';
import { copiesOf, readUnknown } from '../src/features/products/readUnknown';
import { memoryFiles } from './memoryPantryFiles';

const mockManipulate = jest.fn(async (_uri: string, _steps: unknown[], _options: unknown) => ({ uri: 'file:///cache/x.jpg', base64: 'QUJD', width: 1, height: 1 }));
const mockDelete = jest.fn();
jest.mock('expo-image-manipulator', () => ({ manipulateAsync: (...all: [string, unknown[], unknown]) => mockManipulate(...all), SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('expo-file-system', () => ({ File: jest.fn(() => ({ delete: mockDelete })) }));
const mockSize = jest.spyOn(Image, 'getSize') as unknown as jest.Mock;

const read: ReadPack = {
  barcode: null, name: 'Sütlü gofret', brand: 'Deneme', ingredients_text: 'Şeker, süt tozu.', from_photo: true, name_foods: 'gofret, süt',
  label: { seen_on: '2026-12-29', source: 'paket-okuma', url: null },
};
const copies = async () => ({ photos: ['QUJD'], picture: 'data:image/jpeg;base64,QUJD' });
const client = (over: Partial<ApiClient> = {}) => ({ readPack: jest.fn().mockResolvedValue(read), findProducts: jest.fn().mockResolvedValue([]), ...over }) as unknown as ApiClient;

beforeEach(() => {
  jest.clearAllMocks();
  connectPantry(createPantry(memoryFiles().api));
});

it('sends the photo and the barcode, nothing about a person, and keeps the picture on the phone', async () => {
  const api = client();
  const [found] = await readUnknown('file:///a.jpg', '8690000000017', api, copies);
  expect(jest.mocked(api.readPack!).mock.calls).toEqual([[{ photos: ['QUJD'], barcode: '8690000000017' }]]);
  expect(found).toMatchObject({ name: 'Sütlü gofret', picture: 'data:image/jpeg;base64,QUJD', found: { in: 'record', record: { from_photo: true, barcode: '' } } });
});

it('takes the recorded product when a front it could read names one', async () => {
  const recorded = { ...read, barcode: '8690000000024', from_photo: false, label: { seen_on: '2024-01-01', source: 'off-turkiye', url: 'https://example.org' } };
  const api = client({ readPack: jest.fn().mockResolvedValue({ ...read, ingredients_text: null }), findProducts: jest.fn().mockResolvedValue([recorded]) });
  expect(await readUnknown('file:///a.jpg', null, api, copies)).toMatchObject([{ barcode: '8690000000024' }]);
});

it('gives nothing when it is off, fails, or sees no product', async () => {
  for (const readPack of [undefined, jest.fn().mockRejectedValue(new Error('x')), jest.fn().mockResolvedValue(null)]) {
    expect(await readUnknown('file:///a.jpg', null, client({ readPack }), copies)).toEqual([]);
  }
  expect(await readUnknown('file:///a.jpg', null, client(), async () => { throw new Error('x'); })).toEqual([]);
});

it('makes a whole and four close-ups of a large photo, one of a small one, and leaves no file behind', async () => {
  mockSize.mockResolvedValue({ width: 3000, height: 4000 });
  expect((await copiesOf('file:///a.jpg')).photos).toHaveLength(5);
  expect(mockManipulate.mock.calls.flatMap(([, steps]) => steps).filter((step) => 'crop' in (step as object))).toEqual([
    { crop: { originX: 0, originY: 0, width: 1650, height: 2200 } }, { crop: { originX: 1350, originY: 0, width: 1650, height: 2200 } },
    { crop: { originX: 0, originY: 1800, width: 1650, height: 2200 } }, { crop: { originX: 1350, originY: 1800, width: 1650, height: 2200 } }]);
  expect(mockDelete).toHaveBeenCalledTimes(6);
  mockSize.mockResolvedValue({ width: 900, height: 700 });
  expect((await copiesOf('file:///a.jpg')).photos).toHaveLength(1);
  mockSize.mockResolvedValue({ width: 3000, height: 4000 });
  mockManipulate.mockResolvedValue({ uri: '', base64: 'a'.repeat(900_000), width: 1, height: 1 });
  expect((await copiesOf('file:///a.jpg')).photos).toHaveLength(1);
});

it('accepts only an answer that fits the contract', async () => {
  const answer = (body: unknown) => createHttpClient({ baseUrl: 'https://x.test', fetchImpl: async () => new Response(JSON.stringify(body), { status: 200 }) }).readPack!({ photos: ['a'] });
  expect(await answer({ product: read })).toEqual(read);
  expect(await answer({ product: null })).toBeNull();
  await expect(answer({ product: { ...read, name: 7 } })).rejects.toThrow();
  await expect(answer({})).rejects.toThrow();
});
