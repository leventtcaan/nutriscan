import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { createOcrClient, resolveOcrUrl } from '../../api/ocr';
import type { PhotoCrop } from './LabelCropScreen';
import { parseReading } from './parseReading';
import { forgetScanPhoto } from './scanFiles';
import type { Photo, ScanResult } from './types';

const cloudUrl = resolveOcrUrl(process.env.EXPO_PUBLIC_OCR_URL);
export const cloudOcrAvailable = Platform.OS === 'android' && cloudUrl !== undefined;

async function preparePhoto(photo: Photo, crop: PhotoCrop | null) {
  const context = ImageManipulator.manipulate(photo.uri);
  try {
    if (crop) context.crop(crop);
    const image = await context.renderAsync();
    try {
      return await image.saveAsync({ base64: true, format: SaveFormat.JPEG, compress: 0.9 });
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

export async function scanGoogleLabel(photo: Photo, crop: PhotoCrop | null, signal: AbortSignal): Promise<ScanResult> {
  if (!cloudUrl || signal.aborted) throw new Error('Cloud OCR unavailable.');
  const prepared = await preparePhoto(photo, crop);
  let keep = false;
  try {
    if (!prepared.base64 || signal.aborted) throw new Error('Scan stopped.');
    const raw = await createOcrClient(cloudUrl)(prepared.base64, signal);
    if (signal.aborted) throw new Error('Scan stopped.');
    if (!raw.lines.length) return { kind: 'unreadable' };
    if (raw.width !== prepared.width || raw.height !== prepared.height) return { kind: 'unreadable' };
    const result = parseReading({ ...raw, unread: [] }, prepared.uri);
    if (result.kind !== 'label') return result;
    // Cloud Vision gives boxes for detected text. It cannot attest that every line was captured.
    keep = true;
    return { kind: 'label', label: { ...result.label, complete: false } };
  } finally {
    if (!keep) forgetScanPhoto(prepared.uri);
  }
}
