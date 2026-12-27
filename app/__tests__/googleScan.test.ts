import { ImageManipulator } from 'expo-image-manipulator';
import { createOcrClient } from '../src/api/ocr';
import { scanGoogleLabel } from '../src/features/scan/googleScan';
import { parseReading } from '../src/features/scan/parseReading';
import { forgetScanPhoto } from '../src/features/scan/scanFiles';

jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: jest.fn() }, SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('../src/api/ocr', () => ({
  resolveOcrUrl: () => 'https://ocr.example.test/v1/ocr', createOcrClient: jest.fn(),
}));
jest.mock('../src/features/scan/parseReading', () => ({ parseReading: jest.fn() }));
jest.mock('../src/features/scan/scanFiles', () => ({ forgetScanPhoto: jest.fn() }));

const photo = { uri: 'file:///cache/source.jpg', width: 400, height: 300 };
const prepared = { uri: 'file:///cache/crop.jpg', width: 200, height: 100, base64: 'cropped' };
const crop = { originX: 20, originY: 15, width: 200, height: 100 };
const cropImage = jest.fn();
const upload = jest.fn();
const raw = { text: 'İçindekiler: şeker', width: 200, height: 100, lines: [{
  text: 'İçindekiler: şeker', confidence: 0.98, box: { x: 0.1, y: 0.2, width: 0.7, height: 0.1 }, words: [],
}] };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(ImageManipulator.manipulate).mockReturnValue({
    crop: cropImage, release: jest.fn(), renderAsync: jest.fn().mockResolvedValue({
      saveAsync: jest.fn().mockResolvedValue(prepared), release: jest.fn(),
    }),
  } as unknown as ReturnType<typeof ImageManipulator.manipulate>);
  jest.mocked(createOcrClient).mockReturnValue(upload);
});

it('keeps the crop and its geometry but requires the user to confirm completeness', async () => {
  upload.mockResolvedValue(raw);
  jest.mocked(parseReading).mockReturnValue({ kind: 'label', label: {
    photo: prepared, ingredientsText: raw.text, lines: raw.lines, complete: true, nutrition: {}, basis: 'per_100g',
  } });
  const { signal } = new AbortController();
  await expect(scanGoogleLabel(photo, crop, signal)).resolves.toMatchObject({
    kind: 'label', label: { photo: prepared, complete: false },
  });
  expect(cropImage).toHaveBeenCalledWith(crop);
  expect(upload).toHaveBeenCalledWith('cropped', signal);
  expect(parseReading).toHaveBeenCalledWith({ ...raw, unread: [] }, prepared.uri);
  expect(forgetScanPhoto).not.toHaveBeenCalled();
});

it('deletes the prepared crop when the service returns no lines', async () => {
  upload.mockResolvedValue({ ...raw, lines: [] });
  await expect(scanGoogleLabel(photo, crop, new AbortController().signal)).resolves.toEqual({ kind: 'unreadable' });
  expect(forgetScanPhoto).toHaveBeenCalledWith(prepared.uri);
  expect(parseReading).not.toHaveBeenCalled();
});
