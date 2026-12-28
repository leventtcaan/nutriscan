import { Image } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import type { KnownProduct } from '../../api/types';
import { recordedDraft } from '../../state/session';
import { byFront, type Recognised } from './identify';

/** The whole pack, then four close-ups: the service makes every photo small, and the print of an ingredient list is smaller. */
const WHOLE = 1600;
const CLOSE = 1400;
const CLOSE_SHARE = 0.55;
/** The picture beside the product's name. It stays on the phone. */
const PICTURE = 320;
/** The service refuses more (openapi.yaml); then the whole photo has to do. */
const MOST_CHARACTERS = 3_600_000;

export interface PackCopies {
  photos: string[];
  picture: string | null;
}

/** New, smaller JPEGs. They carry nothing of the original file: no place, no time, no phone. */
export async function copiesOf(uri: string): Promise<PackCopies> {
  // Loaded here because the import itself throws in a build without the native part.
  const { manipulateAsync, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const { width, height } = await Image.getSize(uri);
  const wide = width >= height;
  const copy = async (side: number, compress: number, crop?: { originX: number; originY: number; width: number; height: number }) => {
    const longest = crop ? Math.max(crop.width, crop.height) : Math.max(width, height);
    const small = longest > side ? [{ resize: wide ? { width: side } : { height: side } }] : [];
    const made = await manipulateAsync(uri, [...(crop ? [{ crop }] : []), ...small], { compress, format: SaveFormat.JPEG, base64: true });
    try {
      new File(made.uri).delete();
    } catch {
      // The phone empties this folder by itself.
    }
    return made.base64!;
  };
  const part = { width: Math.floor(width * CLOSE_SHARE), height: Math.floor(height * CLOSE_SHARE) };
  const corners = Math.max(width, height) > WHOLE
    ? [0, 1].flatMap((down) => [0, 1].map((right) => ({ ...part, originX: right * (width - part.width), originY: down * (height - part.height) }))) : [];
  const [picture, whole, ...close] = await Promise.all([copy(PICTURE, 0.7), copy(WHOLE, 0.8), ...corners.map((corner) => copy(CLOSE, 0.75, corner))]);
  const photos = [whole, ...close];
  const fits = photos.reduce((sum, { length }) => sum + length, 0) <= MOST_CHARACTERS;
  return { photos: fits ? photos : [whole], picture: `data:image/jpeg;base64,${picture}` };
}

/**
 * A pack nobody knows, read by the language model behind our service. Only for a person who allowed it: the photo leaves
 * the phone. The best first; empty when nothing could be read, for whatever reason. Never rejects.
 */
export async function readUnknown(uri: string, barcode: string | null, client: ApiClient = api, copies: typeof copiesOf = copiesOf): Promise<Recognised[]> {
  try {
    if (!client.readPack) return [];
    const { photos, picture } = await copies(uri);
    const read = await client.readPack({ photos, ...(barcode && { barcode }) });
    if (!read) return [];
    if (!read.ingredients_text && !barcode && read.name) {
      // It read a front the phone could not. Someone may have recorded that product with its ingredients.
      const recorded = (await byFront([read.brand, read.name].filter(Boolean).join('\n'), client)).filter(({ found }) => found);
      if (recorded.length > 0) return recorded;
    }
    const record: KnownProduct = { ...read, barcode: read.barcode ?? '', photo: picture };
    return [{ barcode: record.barcode, name: record.name, brand: record.brand, picture, found: recordedDraft(record) ? { in: 'record', record } : null }];
  } catch {
    return [];
  }
}

/** Read by a language model; the screens say so. */
export const byLanguageModel = ({ label }: Pick<KnownProduct, 'label'>) => label.source === 'paket-okuma';
