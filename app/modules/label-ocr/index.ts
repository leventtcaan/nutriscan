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
  readLabel(photoUri: string, number: number): Promise<RawReading>;
  cancelReading(upTo: number): void;
  forgetPhoto(photoUri: string): void;
}

/** Null in Expo Go, on Android and in tests: there is no reader there and the user writes the text by hand. */
const module = requireOptionalNativeModule<LabelOcrModule>('LabelOcr');

export const canReadLabels = module !== null;

let readings = 0;

export async function readLabel(photoUri: string): Promise<RawReading> {
  if (!module) throw new Error('Label reading is not available in this build.');
  return module.readLabel(photoUri, ++readings);
}

/** Stops every reading asked for so far, running or waiting; their promises reject. */
export function cancelReading(): void {
  module?.cancelReading(readings);
}

/** Deletes the app's own copy of a photo that is no longer needed. Files from elsewhere are left alone. */
export function forgetPhoto(photoUri: string): void {
  module?.forgetPhoto(photoUri);
}
