import { type BarcodeType, scanFromURLAsync } from 'expo-camera';
import { Platform } from 'react-native';
import { readBarcode } from '../../../modules/label-ocr';

/** The codes printed on food. */
export const BARCODES: BarcodeType[] = ['ean13', 'ean8', 'upc_a'];

/** The barcode on a photo that was taken or chosen; null when there is none, or more than one. Never rejects. */
export async function barcodeOn(photo: string): Promise<string | null> {
  // expo-camera finds only QR codes in a photo on an iPhone, so there our own module looks.
  if (Platform.OS !== 'android') return readBarcode(photo);
  const found = await scanFromURLAsync(photo, BARCODES).catch(() => []);
  const codes = new Set(found.map(({ data }) => data));
  return codes.size === 1 ? [...codes][0] : null;
}
