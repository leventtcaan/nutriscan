import { readLabel } from '../../../modules/label-ocr';
import { parseReading } from './parseReading';
import type { ScanLabel } from './types';

/** Reads a photo on the phone. The photo is never uploaded. */
export const scanLabel: ScanLabel = async (photoUri) => {
  const reading = await readLabel(photoUri);
  if (__DEV__) console.log(`label read: ${reading.wholeMs} ms whole + ${reading.tilesMs} ms tiles, ${reading.lines.length} lines`);
  return parseReading(reading, photoUri);
};
