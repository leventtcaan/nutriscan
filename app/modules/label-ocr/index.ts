import { requireOptionalNativeModule } from 'expo-modules-core';
import type { Box, TextLine } from '../../src/features/scan/types';

export interface RawWord {
  text: string;
  box: Box;
}

export interface RawLine extends TextLine {
  words: RawWord[];
}

/** What the phone read, before any meaning is given to it. */
export interface RawReading {
  width: number;
  height: number;
  lines: RawLine[];
  /** Places where text was detected but not read. */
  unread: Box[];
  wholeMs: number;
  tilesMs: number;
}

interface LabelOcrModule {
  readLabel(photoUri: string): Promise<RawReading>;
  cancelReading(): void;
}

/** Null in Expo Go, on Android and in tests: there is no reader there and the user writes the text by hand. */
const module = requireOptionalNativeModule<LabelOcrModule>('LabelOcr');

export const canReadLabels = module !== null;

export async function readLabel(photoUri: string): Promise<RawReading> {
  if (!module) throw new Error('Label reading is not available in this build.');
  return module.readLabel(photoUri);
}

/** Stops after the current step; the pending `readLabel` rejects. */
export function cancelReading(): void {
  module?.cancelReading();
}
