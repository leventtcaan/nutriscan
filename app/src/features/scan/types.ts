/**
 * What the screens know about reading a label. The camera and the text recognition live behind this file, so the
 * screens can be built and tested without a phone, and the recognition engine can change without touching them.
 */

/** Position inside the photo, as fractions (0–1) of its width and height, origin at the top left. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextLine {
  text: string;
  /** 0–1, as reported by the recognition engine. */
  confidence: number;
  box: Box;
  /** Word positions, when the engine gives them. */
  words?: { text: string; box: Box }[];
  /** True for lines that `ingredientsText` was made from. */
  inIngredients?: boolean;
}

export interface Photo {
  uri: string;
  width: number;
  height: number;
}

export type LabelNutrient = 'sugars_g' | 'salt_g' | 'carbohydrate_g' | 'fat_g' | 'saturated_fat_g';

/** The numbers the phone can find in a nutrition table. */
export const TABLE_FIELDS: readonly LabelNutrient[] = ['sugars_g', 'salt_g', 'carbohydrate_g', 'fat_g', 'saturated_fat_g'];

/** Which product a photo belongs to, when its barcode or its front said so. */
export interface PackId {
  barcode: string;
  name: string | null;
  /** The front of the pack as an address an image can show, when the product data has it. */
  picture?: string | null;
}

/** A photo that was read. `ingredientsText` and confirmed nutrients go to the service, not the photo. */
export interface ScannedLabel {
  photo: Photo;
  /** Reading order; the lines of the ingredients block stand together. */
  lines: TextLine[];
  /** From the "İçindekiler" heading to the end of the block, warnings and claims included. Line breaks as printed. */
  ingredientsText: string;
  /** Numbers read from the nutrition table, in Turkish decimal notation. Shown for confirmation, never trusted silently. */
  nutrition: Partial<Record<LabelNutrient, string>>;
  basis: 'per_100g' | 'per_100ml';
  /**
   * False when text was detected on the photo but could not be read. A skipped "içerebilir" line looks exactly like a
   * clean label, so the screens must not show "Engel bulunmadı" then.
   */
  complete: boolean;
  pack?: PackId;
}

export type ScanResult =
  | { kind: 'label'; label: ScannedLabel }
  /** `text`: the largest words on this side, usually the front with the product's name. */
  | { kind: 'no_ingredients'; text: string; /** Letters on the whole side. */ print?: number; tiny?: boolean }
  /** `tiny`: the print is too small on this photo to be read well; the phone was held too far away. */
  | { kind: 'unreadable'; tiny?: boolean };

export type ScanLabel = (photoUri: string) => Promise<ScanResult>;

/** Boxes on the photo for a word the service reported (`Mention.raw`); empty when it cannot be placed. */
export type LocateText = (label: ScannedLabel, text: string) => Box[];
