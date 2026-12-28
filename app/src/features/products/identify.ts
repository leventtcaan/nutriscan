import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import type { KnownProduct } from '../../api/types';
import { askedConditions } from '../../state/people';
import { emptyDraft, getSession, recordedText, startFromRecord } from '../../state/session';
import { getTrip, type TripItem } from '../../state/trip';
import { getPantry } from '../pantry/pantry';
import type { Product } from '../pantry/pantryStore';
import { buildAnalysisRequest } from '../review/reviewModel';
import { openFromTrip, openStored, openWithoutPhoto } from '../results/photo';

/** A product we can name before its ingredients were photographed, with the best thing we know about it. */
export interface Recognised {
  barcode: string;
  name: string | null;
  brand: string | null;
  found:
    | { in: 'pantry'; product: Product }
    | { in: 'trip'; item: TripItem }
    /** The ingredients somebody recorded for it, or the foods its name says: enough for a warning, never for "Engel bulunmadı". */
    | { in: 'record'; record: KnownProduct }
    /** Only its name is known. */
    | null;
}

/** "076223000264" and "0076223000264" are the same code; scanners report either. */
const bare = (barcode: string) => barcode.replace(/^0+/, '');

/** What the user looked at before wins: it was read from the pack itself. */
function onPhone(barcode: string): Recognised | null {
  const same = (other?: string | null) => Boolean(other) && bare(other!) === bare(barcode);
  const product = getPantry().get().products.find((kept) => same(kept.barcode));
  if (product) return { barcode, name: product.name, brand: null, found: { in: 'pantry', product } };
  const item = getTrip().find(({ pack }) => same(pack?.barcode));
  return item ? { barcode, name: item.pack!.name, brand: null, found: item.record ? { in: 'record', record: item.record } : { in: 'trip', item } } : null;
}

const known = (record: KnownProduct): Recognised => onPhone(record.barcode) ?? {
  barcode: record.barcode, name: record.name, brand: record.brand, found: recordedText(record) ? { in: 'record', record } : null,
};

/** Null when nobody knows it. Never rejects: without an answer the camera goes on as before. */
export async function byBarcode(barcode: string, client: ApiClient = api): Promise<Recognised | null> {
  await getPantry().load();
  const mine = onPhone(barcode);
  if (mine) return mine;
  const [record] = await client.findProducts?.({ barcode }).catch(() => []) ?? [];
  return record ? known(record) : null;
}

/** A name that promises something is missing: "Glutensiz", "Laktozsuz", "Gluten Free", "Şekersiz". */
const FREE_FROM = /(gluten|laktoz|süt|şeker|yumurta|tuz)s[ıiuü]z|free/iu;

/**
 * True when what we know already answers the question, so nobody has to turn the pack: the user looked at it before, or
 * its recorded ingredients hold something. A record without a finding settles nothing.
 */
export async function answers({ name, found }: Recognised, client: ApiClient = api): Promise<boolean> {
  if (!found) return false;
  if (found.in !== 'record') return true;
  // "Glutensiz yulaf" whose record says only "yulaf": the pack says more than the record, so the pack is read.
  if (name && FREE_FROM.test(name)) return false;
  const conditions = askedConditions(getSession());
  if (conditions.length === 0) return false;
  const draft = { ...emptyDraft, ingredientsText: recordedText(found.record) };
  const answer = await client.createAnalysis(buildAnalysisRequest(draft, conditions)).catch(() => null);
  return Boolean(answer?.results.some(({ outcome }) => outcome === 'NOT_SUITABLE' || outcome === 'CAUTION'));
}

/** The few products whose names stand on the front of the pack. Only the words go out, never the photo. */
export async function byFront(text: string, client: ApiClient = api): Promise<Recognised[]> {
  if (text.trim().length < 2) return [];
  await getPantry().load();
  return (await client.findProducts?.({ front_text: text.trim().slice(0, 2000) }).catch(() => []) ?? []).map(known);
}

/** Makes it the open product; the result screen takes it from there. */
export function openRecognised({ found }: Recognised): void {
  if (found?.in === 'pantry') openStored(found.product);
  if (found?.in === 'trip') openFromTrip(found.item);
  if (found?.in === 'record') openWithoutPhoto(() => startFromRecord(found.record));
}
