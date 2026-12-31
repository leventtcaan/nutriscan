import { readLabel, readQuick } from '../../../modules/label-ocr';
import { readNutrition } from './nutrition';
import { parseReading } from './parseReading';
import type { LabelNutrient, ScanLabel, ScannedLabel } from './types';

/** Reads a photo on the phone. Nothing is uploaded here; see readUnknown.ts for the one case that is. */
export const scanLabel: ScanLabel = async (photoUri) => {
  const reading = await readLabel(photoUri);
  if (__DEV__) console.log(`label read: ${reading.wholeMs} ms whole + ${reading.tilesMs} ms tiles, ${reading.lines.length} lines`);
  const result = parseReading(reading, photoUri);
  return result.kind !== 'label' && isTiny(reading) ? { ...result, tiny: true } : result;
};

/**
 * Below this height in pixels words are lost. Measured on 22 photos of packs made smaller step by step, on a Mac with the phone's
 * reader: half of them kept over 80 of 100 words at 22 pixels, over 72 at 16, and only 45 at 12.
 */
export const TINY_PX = 14;
/** A few words say nothing about the distance: the front of a pack has small print too. */
const TINY_WORDS = 12;

function isTiny({ height, lines }: Awaited<ReturnType<typeof readLabel>>): boolean {
  const heights = lines.flatMap(({ words }) => words).filter(({ text }) => text.length >= 4).map(({ box }) => box.height * height).sort((a, b) => a - b);
  return heights.length >= TINY_WORDS && heights[heights.length >> 1] < TINY_PX;
}

/**
 * More print than this is no front. Measured on real packs: nine fronts in ten have under 222 letters; the ingredient
 * sides whose heading the quick reading missed, and which then looked like another product, all had over 470.
 */
export const FRONT_LETTERS = 300;

/** The large words on the front of a pack, before the slow reading. Null when this side can hold the ingredients. */
export async function scanFront(photoUri: string): Promise<string | null> {
  const reading = await readQuick(photoUri);
  if (__DEV__ && reading) console.log(`front read: ${reading.wholeMs} ms`);
  if (!reading || reading.lines.reduce((letters, { text }) => letters + text.length, 0) > FRONT_LETTERS) return null;
  const result = parseReading(reading, photoUri);
  return result.kind === 'no_ingredients' ? result.text : null;
}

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
