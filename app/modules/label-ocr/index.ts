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
  /** False when the engine cannot detect unread text separately. Omitted by the existing Apple reader. */
  unreadDetectionAvailable?: boolean;
  wholeMs: number;
  tilesMs: number;
}

/** Smaller JPEGs of a photo in base64, and the size of the upright original. */
export interface Copies {
  jpegs: string[];
  width: number;
  height: number;
}

export interface Settled {
  /** The lens and the light came to rest in time. */
  settled: boolean;
  /** The lens is as near as it goes: what stands before it may be nearer still. */
  nearest: boolean;
}

interface LabelOcrModule {
  readLabel(photoUri: string, number: number): Promise<RawReading>;
  /** iPhone only; missing on Android. */
  readQuick?(photoUri: string): Promise<RawReading>;
  /** iPhone only; missing on Android. */
  readBarcode?(photoUri: string): Promise<string | null>;
  /** iPhone only; missing on Android. */
  copies?(photoUri: string, side: number, share: number, quality: number): Promise<Copies>;
  /** iPhone only; missing on Android. */
  keepOutOfBackup?(folderUri: string): boolean;
  /** iPhone only, like the two below; missing on Android. */
  aimCamera?(close: boolean): Promise<boolean>;
  focusCamera?(x: number, y: number): Promise<boolean>;
  settleCamera?(patienceMs: number): Promise<Settled | null>;
  cancelReading(upTo: number): void;
  forgetPhoto(photoUri: string): void;
}

/** Null in Expo Go and builds without the local module. */
const module = requireOptionalNativeModule<LabelOcrModule>('LabelOcr');

/** Local OCR is available only when the native module was linked into this build. */
export const canReadLabels = module !== null;

let readings = 0;

export async function readLabel(photoUri: string): Promise<RawReading> {
  if (!module) throw new Error('Label reading is not available in this build.');
  return module.readLabel(photoUri, ++readings);
}

/** The large words on a photo, read much faster than the whole label. Null where the phone's module has no quick reading. */
export async function readQuick(photoUri: string): Promise<RawReading | null> {
  return await module?.readQuick?.(photoUri).catch(() => null) ?? null;
}

/** The barcode on a photo. Null without one, with several, or when this phone's module cannot look for it. */
export async function readBarcode(photoUri: string): Promise<string | null> {
  return await module?.readBarcode?.(photoUri).catch(() => null) ?? null;
}

/**
 * The whole photo at most `side` long or, with a `share` below 1, its four corners, each that part of the width and height.
 * Null where the phone's module cannot make them.
 */
export async function makeCopies(photoUri: string, side: number, share: number, quality: number): Promise<Copies | null> {
  return await module?.copies?.(photoUri, side, share, quality) ?? null;
}

/** True where this phone lets us focus and zoom the open camera. */
export const canFocusCamera = Boolean(module?.settleCamera);

/** Looks at the middle again; `close` for small print. False without an open camera. Never rejects, like the two below. */
export async function aimCamera(close: boolean): Promise<boolean> {
  return await module?.aimCamera?.(close).catch(() => false) ?? false;
}

/** Focuses on a place in the picture on the screen; `x` and `y` are parts of its width and height. */
export async function focusCamera(x: number, y: number): Promise<boolean> {
  return await module?.focusCamera?.(x, y).catch(() => false) ?? false;
}

/** Resolves when the lens has stopped moving, at the latest after `patienceMs`. Null where that cannot be known. */
export async function settleCamera(patienceMs: number): Promise<Settled | null> {
  return await module?.settleCamera?.(patienceMs).catch(() => null) ?? null;
}

/** Leaves a folder and everything in it out of the phone's backup. False when that is not possible here. */
export function keepOutOfBackup(folderUri: string): boolean {
  return module?.keepOutOfBackup?.(folderUri) ?? false;
}

/** Stops every reading asked for so far, running or waiting; their promises reject. */
export function cancelReading(): void {
  module?.cancelReading(readings);
}

/** Deletes the app's own copy of a photo that is no longer needed. Files from elsewhere are left alone. */
export function forgetPhoto(photoUri: string): void {
  module?.forgetPhoto(photoUri);
}
