import { readLabel } from '../../../modules/label-ocr';
import { readNutrition } from './nutrition';
import { parseReading } from './parseReading';
import type { LabelNutrient, ScanLabel, ScannedLabel } from './types';

/** Reads a photo on the phone. The photo is never uploaded. */
export const scanLabel: ScanLabel = async (photoUri) => {
  const reading = await readLabel(photoUri);
  if (__DEV__) console.log(`label read: ${reading.wholeMs} ms whole + ${reading.tilesMs} ms tiles, ${reading.lines.length} lines`);
  return parseReading(reading, photoUri);
};

export interface TableValue {
  value: string;
  basis: ScannedLabel['basis'];
}

/** One number from a photo of the nutrition table, which is often on another side of the pack. Null when not sure. */
export async function scanTable(photoUri: string, field: LabelNutrient): Promise<TableValue | null> {
  const { nutrition, basis } = readNutrition((await readLabel(photoUri)).lines);
  const value = nutrition[field];
  return value === undefined ? null : { value, basis };
}
