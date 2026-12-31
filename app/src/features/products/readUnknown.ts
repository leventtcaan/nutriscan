import { makeCopies } from '../../../modules/label-ocr';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import type { KnownProduct } from '../../api/types';
import { recordedDraft } from '../../state/session';
import { saysMore } from './catalogue';
import { byFront, type Recognised } from './identify';

/**
 * The whole pack, then four close-ups: the service makes every photo small, and the print of an ingredient list is smaller.
 * A front has large words, so there the whole pack is enough: an eighth of the price, and the answer comes twice as fast.
 */
const WHOLE = 1600;
const CLOSE = 1400;
const CLOSE_SHARE = 0.55;
/** The picture beside the product's name. It stays on the phone. */
const PICTURE = 320;
/** The service refuses more (openapi.yaml); then the whole photo has to do. */
const MOST_CHARACTERS = 3_600_000;
/** For everything together, the copies too. Nobody stands before a shelf looking at a screen that never answers. */
const PATIENCE_MS = 30_000;

export interface PackCopies {
  photos: string[];
  picture: string | null;
}

const enough = (photos: string[], picture: string): PackCopies => ({
  photos: photos.reduce((sum, { length }) => sum + length, 0) <= MOST_CHARACTERS ? photos : photos.slice(0, 1),
  picture: `data:image/jpeg;base64,${picture}`,
});

/**
 * New, smaller JPEGs. They carry nothing of the original file: no place, no time, no phone.
 * The iPhone makes them with our own reader: expo-image-manipulator works there with the lowest priority, and on a busy
 * phone its turn never came.
 */
export async function copiesOf(uri: string, front = false): Promise<PackCopies> {
  const whole = await makeCopies(uri, WHOLE, 1, 0.8);
  if (!whole) return otherCopies(uri, front);
  const close = !front && Math.max(whole.width, whole.height) > WHOLE ? await makeCopies(uri, CLOSE, CLOSE_SHARE, 0.75) : null;
  const picture = await makeCopies(uri, PICTURE, 1, 0.7);
  return enough([...whole.jpegs, ...(close?.jpegs ?? [])], picture!.jpegs[0]);
}

/**
 * Where our reader cannot make them. The file is opened once and the copies are made one by one: six times at once blocked
 * the image queue that every picture of the app goes through.
 */
async function otherCopies(uri: string, front: boolean): Promise<PackCopies> {
  // Loaded here because the import itself throws in a build without the native part.
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const file = ImageManipulator.manipulate(uri);
  const original = await file.renderAsync();
  try {
    const { width, height } = original;
    const wide = width >= height;
    const copy = async (side: number, compress: number, crop?: { originX: number; originY: number; width: number; height: number }) => {
      const context = ImageManipulator.manipulate(original);
      if (crop) context.crop(crop);
      if ((crop ? Math.max(crop.width, crop.height) : Math.max(width, height)) > side) context.resize(wide ? { width: side } : { height: side });
      const image = await context.renderAsync();
      const made = await image.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
      context.release();
      image.release();
      try {
        new File(made.uri).delete();
      } catch {
        // The phone empties this folder by itself.
      }
      return made.base64!;
    };
    const picture = await copy(PICTURE, 0.7);
    const photos = [await copy(WHOLE, 0.8)];
    if (!front && Math.max(width, height) > WHOLE) {
      const part = { width: Math.floor(width * CLOSE_SHARE), height: Math.floor(height * CLOSE_SHARE) };
      for (const [right, down] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        photos.push(await copy(CLOSE, 0.75, { ...part, originX: right * (width - part.width), originY: down * (height - part.height) }));
      }
    }
    return enough(photos, picture);
  } finally {
    // A photo of 12 megapixels is 48 MB in memory.
    file.release();
    original.release();
  }
}

export interface PackQuestion {
  barcode?: string | null;
  /** The photo shows a front, no ingredient list. */
  front?: boolean;
  /** Barcodes of products the user said it is not. */
  not?: ReadonlySet<string>;
  cancelled?: () => boolean;
}

/**
 * A pack nobody knows, read by the language model behind our service. Only for a person who allowed it: the photo leaves
 * the phone. The best first, and what the model itself read last: a recorded product with a similar name may be another
 * one. Empty when nothing could be read, for whatever reason, or not in time. Never rejects.
 */
export async function readUnknown(uri: string, question: PackQuestion = {}, client: ApiClient = api, copies: typeof copiesOf = copiesOf): Promise<Recognised[]> {
  let late = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const patience = new Promise<Recognised[]>((done) => { timer = setTimeout(() => { late = true; done([]); }, PATIENCE_MS); });
  try {
    return await Promise.race([read(uri, question, client, copies, () => late), patience]);
  } finally {
    clearTimeout(timer);
  }
}

async function read(uri: string, { barcode, front = false, not, cancelled }: PackQuestion, client: ApiClient, copies: typeof copiesOf, late: () => boolean): Promise<Recognised[]> {
  try {
    if (!client.readPack || cancelled?.()) return [];
    const { photos, picture } = await copies(uri, front);
    if (late() || cancelled?.()) return [];
    const pack = await client.readPack({ photos, ...(barcode && { barcode }) });
    if (!pack || late() || cancelled?.()) return [];
    const record: KnownProduct = { ...pack, barcode: pack.barcode ?? '', photo: picture };
    const own: Recognised = { barcode: record.barcode, name: record.name, brand: record.brand, picture, found: recordedDraft(record) ? { in: 'record', record } : null, read: true };
    if (pack.ingredients_text || barcode || !pack.name) return [own];
    // It read a front the phone could not. Someone may have recorded that product with its ingredients.
    const recorded = (await byFront([pack.brand, pack.name].filter(Boolean).join('\n'), client)).filter((each) => each.found && !not?.has(each.barcode));
    // "Laktozsuz süt" was read: beside a record that says so too, "Süt" and "Laktozsuz kefir" are only noise.
    const said = (each: Recognised) => [each.brand, each.name].filter(Boolean).join(' ');
    // "Kakaolu" was read, "Meyveli" is recorded: each says what the other does not, so it is a sister of this product.
    const possible = recorded.filter((each) => !(saysMore(pack.name!, said(each)) && saysMore(each.name ?? '', [pack.brand, pack.name, each.brand].filter(Boolean).join(' '))));
    const full = possible.filter((each) => !saysMore(pack.name!, said(each)));
    // It opens by itself only when the brand is the same too: "Tulum peyniri" of nobody is not this one.
    return full.length === 1 && full[0].sure && !saysMore(pack.brand ?? '', said(full[0])) ? full : [...(full.length > 0 ? full : possible), own];
  } catch {
    return [];
  }
}

/** Read by a language model; the screens say so. */
export const byLanguageModel = ({ label }: Pick<KnownProduct, 'label'>) => label.source === 'paket-okuma';
