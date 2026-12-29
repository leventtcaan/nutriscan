import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import type { KnownProduct } from '../../api/types';
import { displayName } from '../../components/Avatar';
import { askedConditions, readyPeople } from '../../state/people';
import { getSession, recordedDraft, startFromRecord } from '../../state/session';
import { getTrip, type TripItem } from '../../state/trip';
import { getPantry } from '../pantry/pantry';
import { getMatcher, nameOf } from './catalogueStore';
import { isOld, type Product } from '../pantry/pantryStore';
import { shortReason } from '../results/outcomeExplanation';
import { buildAnalysisRequest, nutrientLabel } from '../review/reviewModel';
import { openFromTrip, openStored, openWithoutPhoto } from '../results/photo';

/** A product we can name before its ingredients were photographed, with the best thing we know about it. */
export interface Recognised {
  barcode: string;
  name: string | null;
  brand: string | null;
  picture?: string | null;
  /** Nearly its whole name stands on the front. */
  sure?: boolean;
  /** What the language model read, not a product from the list. */
  read?: boolean;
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

/** What the user looked at before wins: it was read from the pack itself. After two months the pack is looked at anew. */
function onPhone(barcode: string): Recognised | null {
  const same = (other?: string | null) => Boolean(other) && bare(other!) === bare(barcode);
  const product = getPantry().get().products.find((kept) => same(kept.barcode));
  if (product) return { barcode, name: product.name, brand: null, picture: product.picture, found: { in: 'pantry', product } };
  const item = getTrip().find((each) => same(each.pack?.barcode) && !isOld({ checkedAt: each.at }));
  return item ? { barcode, name: item.pack!.name, brand: null, picture: item.pack!.picture, found: item.record ? { in: 'record', record: item.record } : { in: 'trip', item } } : null;
}

const known = (record: KnownProduct): Recognised => onPhone(record.barcode) ?? {
  barcode: record.barcode, name: record.name, brand: record.brand, picture: record.photo, found: recordedDraft(record) ? { in: 'record', record } : null,
};

/** Null when nobody knows it. Never rejects: without an answer the camera goes on as before. */
export async function byBarcode(barcode: string, client: ApiClient = api): Promise<Recognised | null> {
  await getPantry().load();
  const mine = onPhone(barcode);
  // A record seen earlier today can have been corrected since; what was read from a pack stays as it was read.
  if (mine && mine.found?.in !== 'record') return mine;
  const [record] = await client.findProducts?.({ barcode }).catch(() => []) ?? [];
  if (mine && record && recordedDraft(record)) return { ...mine, picture: record.photo, found: { in: 'record', record } };
  if (mine || record) return mine ?? known(record);
  const listed = nameOf(barcode);
  return listed && { barcode, ...listed, found: null };
}

/** A name that promises something is missing: "Glutensiz", "Laktozsuz", "Gluten Free", "Şekersiz". */
const FREE_FROM = /(gluten|laktoz|süt|şeker|yumurta|tuz)s[ıiuü]z|free/iu;

/** True when the brand needs no line of its own: there is none, or the name says it. */
export const saysBrand = (name: string, brand?: string | null) => name.toLocaleLowerCase('tr-TR').includes((brand ?? '').toLocaleLowerCase('tr-TR'));

/** What a product already says about the people at home, before anybody opens it. */
export interface Glance {
  /** Whom it is about, when there are several people. */
  who: string | null;
  outcome: 'NOT_SUITABLE' | 'CAUTION';
  why: string;
}

/** The strongest warning the record holds; null when it holds none, which settles nothing. Never rejects. */
export async function glance({ name, found }: Recognised, client: ApiClient = api): Promise<Glance | null> {
  if (!found) return null;
  // "Glutensiz yulaf" whose record says only "yulaf": the pack says more than the record, so the pack is read.
  if (found.in === 'record' && name && FREE_FROM.test(name)) return null;
  const people = readyPeople(getSession());
  const conditions = askedConditions(getSession());
  const draft = found.in === 'record' ? recordedDraft(found.record) : found.in === 'pantry' ? found.product : found.item.draft;
  if (conditions.length === 0 || !draft) return null;
  const answer = await client.createAnalysis(buildAnalysisRequest(draft, conditions)).catch(() => null);
  for (const outcome of ['NOT_SUITABLE', 'CAUTION'] as const) {
    const result = answer?.results.find((each) => each.outcome === outcome);
    const person = people.find(({ conditions: theirs }) => result && theirs.includes(result.condition_id));
    if (answer && result) return { who: people.length > 1 && person ? displayName(person) : null, outcome, why: shortReason(result, answer.mentions, (field) => nutrientLabel(field, true)) };
  }
  return null;
}

/**
 * True when what we know already answers the question, so nobody has to turn the pack: the user looked at it before, or
 * its recorded ingredients hold something. A record without a finding settles nothing.
 */
export async function answers(product: Recognised, client: ApiClient = api): Promise<boolean> {
  if (!product.found) return false;
  return product.found.in !== 'record' || await glance(product, client) !== null;
}

/**
 * The product whose name stands almost whole on the front, at once and without the network; what is recorded about it
 * follows with `byBarcode`. Null when no name is that clear, undefined while there is no list on the phone.
 */
export function sureOnFront(text: string): Recognised | null | undefined {
  const matcher = getMatcher();
  if (!matcher) return undefined;
  const [first] = matcher(text);
  return first?.sure ? onPhone(first.barcode) ?? { barcode: first.barcode, name: first.name, brand: first.brand, found: null } : null;
}

/**
 * The few products whose names stand on the front of the pack. With the list on the phone nothing that was read leaves
 * it; without the list the words go out, never the photo.
 */
export async function byFront(text: string, client: ApiClient = api): Promise<Recognised[]> {
  if (text.trim().length < 2) return [];
  await getPantry().load();
  const matcher = getMatcher();
  if (matcher) {
    const found = matcher(text);
    // Beside a name that stands there whole, the half matches are only noise.
    const sure = found.filter((each) => each.sure);
    return Promise.all((sure.length > 0 ? sure : found).map(async ({ barcode, name, brand, sure: whole }) => (
      { ...(await byBarcode(barcode, client) ?? { barcode, name, brand, found: null }), sure: whole })));
  }
  return (await client.findProducts?.({ front_text: text.trim().slice(0, 2000) }).catch(() => []) ?? []).map(known);
}

/** Makes it the open product; the result screen takes it from there. */
export function openRecognised({ found }: Recognised): void {
  if (found?.in === 'pantry') openStored(found.product);
  if (found?.in === 'trip') openFromTrip(found.item);
  if (found?.in === 'record') openWithoutPhoto(() => startFromRecord(found.record));
}
