import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import type { KnownProduct } from '../../api/types';
import { completeRecord, getSession } from '../../state/session';
import { getSettings } from '../../state/settings';
import { byBarcode, type Recognised } from './identify';

/** The contract's limit (openapi.yaml). */
const LONGEST = 120;
const RETRY_MS = 60_000;

/** True for a product we can name while nobody recorded what is in it. */
export const lacksList = ({ name, found }: Pick<Recognised, 'name' | 'found'>): boolean => (
  /\p{L}{2}/u.test(name ?? '') && (found === null || (found.in === 'record' && !found.record.ingredients_text)));

/** One search for one product, however many screens ask for it. */
const searches = new Map<string, { answer: Promise<Recognised | null>; until: number }>();
export const forgetSearches = () => searches.clear();

/**
 * The same product with its ingredients: from our own list, else from a page on the web. Only the name and the brand leave
 * the phone. A miss is tried again after a minute, a failed request at the next ask. Never rejects.
 */
export function withList(product: Recognised, client: ApiClient = api): Promise<Recognised | null> {
  const key = [product.barcode, product.brand, product.name].join('|');
  const running = searches.get(key);
  if (running && Date.now() < running.until) return running.answer;
  const search = {
    until: Infinity,
    answer: find(product, client).then((found) => {
      if (!found) search.until = Date.now() + RETRY_MS;
      return found;
    }, () => {
      if (searches.get(key) === search) searches.delete(key);
      return null;
    }),
  };
  searches.set(key, search);
  return search.answer;
}

async function find(product: Recognised, client: ApiClient): Promise<Recognised | null> {
  // From the names on the phone: what is recorded for it was not asked yet.
  const known = product.found === null && product.barcode ? await byBarcode(product.barcode, client) : null;
  if (known?.found && !lacksList(known)) return known;
  if (getSettings().readUnknown === 'off') return null;
  const listed = await client.findList?.({ name: product.name!.slice(0, LONGEST), brand: product.brand?.slice(0, LONGEST) ?? null });
  if (!listed?.ingredients_text) return null;
  const { found = null } = known ?? product;
  const before = found?.in === 'record' ? found.record : null;
  const picture = product.picture ?? before?.photo ?? null;
  const record: KnownProduct = {
    ...before, ...listed, barcode: product.barcode, name: product.name, brand: product.brand, photo: picture, nutrition: before?.nutrition ?? null,
    pack_statements: [...new Set([...(before?.pack_statements ?? []), ...(listed.pack_statements ?? [])])],
  };
  return { ...product, picture, found: { in: 'record', record } };
}

/** Looks for the ingredients of the open product while its name already gave an answer. True while it does. */
export function useMissingList(record: KnownProduct, client: ApiClient = api): boolean {
  const [seeking, setSeeking] = useState(false);
  useEffect(() => {
    const product: Recognised = { barcode: record.barcode, name: record.name, brand: record.brand, picture: record.photo, found: { in: 'record', record } };
    if (!lacksList(product)) return undefined;
    let shown = true;
    setSeeking(true);
    void withList(product, client).then((full) => {
      if (!shown) return;
      setSeeking(false);
      if (full?.found?.in === 'record' && getSession().record === record) completeRecord(full.found.record);
    });
    return () => { shown = false; };
  }, [client, record]);
  return seeking;
}

/** Found on a page of the web by the language model; the screens say so. */
export const fromWeb = ({ label }: Pick<KnownProduct, 'label'>) => label.source === 'web-arama';
