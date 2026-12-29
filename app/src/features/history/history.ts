import type { Outcome } from '../../api/types';
import type { Person } from '../../state/people';
import type { TripItem } from '../../state/trip';
import { evaluator, warnedMost } from '../pantry/evaluations';
import { badge } from '../pantry/badge';
import { titleFrom } from '../pantry/title';
import { ingredientList } from '../results/ingredientList';
import type { Product } from '../pantry/pantryStore';
import { tripProduct } from '../pantry/tripProduct';
import { ringAllowed, type RingValue, ringValues } from '../nutrition/ring';

/** One product the user looked at, whether it was put on a list or not. */
export interface Entry {
  id: string;
  /** When its label was last looked at. */
  at: number;
  product: Product;
  /** Set while it is only in the history; a kept product has its own page. */
  item?: TripItem;
  favourite: boolean;
}

export const FILTERS = ['all', 'favourite', 'avoid', 'good', 'NOT_SUITABLE', 'CAUTION', 'UNVERIFIED', 'NO_ISSUE_FOUND'] as const;
export type Filter = typeof FILTERS[number];
export type Period = 'today' | 'yesterday' | 'week' | 'older';

/** Both stores as one list, the latest look first. */
export function entriesOf(looked: readonly TripItem[], kept: readonly Product[]): Entry[] {
  return [
    ...looked.map((item): Entry => ({ id: item.id, at: item.at, product: tripProduct(item), item, favourite: Boolean(item.favourite) })),
    ...kept.map((product): Entry => ({ id: product.id, at: product.checkedAt, product, favourite: product.shelf === 'buy' })),
  ].sort((a, b) => b.at - a.at);
}

const renamed = new WeakMap<Entry, { label: object; entry: Entry }>();

/**
 * A photographed label has no name, so it is called after the first things on it; once they were recognised, in their
 * right spelling: "Sütlü çikolata", not "Sütlüi Çikolata". The same answer always gives the same entry.
 */
export function named(entry: Entry, conditions: readonly string[]): Entry {
  const { item, product } = entry;
  const label = item && !item.pack?.name ? evaluator.label(product, conditions) : undefined;
  if (!label) return entry;
  const known = renamed.get(entry);
  if (known?.label === label) return known.entry;
  const { rows } = ingredientList({ text: product.ingredientsText, mentions: label.mentions, words: [], record: item?.record });
  const name = rows.length > 0 ? titleFrom(rows.slice(0, 2).map(({ text }) => text).join(', ')) : product.name;
  const result = name === product.name ? entry : { ...entry, product: { ...product, name } };
  renamed.set(entry, { label, entry: result });
  return result;
}

/** Whole days between two moments by the calendar, so 23:50 is "Dün" at 00:10. */
export function daysAgo(at: number, now = Date.now()): number {
  const day = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((day(now) - day(at)) / 86_400_000));
}

export function periodOf(at: number, now = Date.now()): Period {
  const days = daysAgo(at, now);
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? 'week' : 'older';
}

/** The strongest answer for these people; null while one of them has none and nothing was found so far. */
export function outcomeOf({ product }: Pick<Entry, 'product'>, people: readonly Person[], conditions: readonly string[]): Outcome | null {
  const { outcome, clear } = badge(product, people, conditions);
  return outcome ?? (clear ? 'NO_ISSUE_FOUND' : null);
}

/** The ring's values; null when it may not be drawn. It looks at everyone at home, whoever the list is filtered to. */
export function ringOf(product: Product, conditions: readonly string[]): RingValue[] | null {
  const outcomes = evaluator.outcomes(product, conditions);
  if (!outcomes || !ringAllowed(conditions.map((id) => outcomes[id]))) return null;
  const values = ringValues(product);
  return values.some(({ level }) => level) ? values : null;
}

const lowCount = (values: readonly RingValue[]) => values.filter(({ level }) => level === 'low').length;

/** Nobody is warned about it, all four values are known, and at least three of them are low. */
export function isGood({ product }: Pick<Entry, 'product'>, conditions: readonly string[]): boolean {
  const outcomes = evaluator.outcomes(product, conditions);
  const values = ringOf(product, conditions);
  return Boolean(values && outcomes && !Object.values(outcomes).includes('CAUTION') && values.every(({ level }) => level) && lowCount(values) >= 3);
}

const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase('tr-TR');

export function filterEntries(
  entries: readonly Entry[], { filter, query, people, conditions }: { filter: Filter; query: string; people: readonly Person[]; conditions: readonly string[] },
): Entry[] {
  const wanted = fold(query.trim());
  return entries.filter((entry) => {
    const { product, favourite } = entry;
    if (wanted && !fold(product.name).includes(wanted) && !fold(product.ingredientsText).includes(wanted)) return false;
    if (filter === 'all') return true;
    if (filter === 'favourite') return favourite;
    if (filter === 'avoid') return product.shelf === 'avoid';
    if (filter === 'good') return isGood(entry, conditions);
    return outcomeOf(entry, people, conditions) === filter;
  });
}

/** The row says "Uygun değil · Annem", so the page opens on Annem. */
export function personToShow({ product }: Entry, people: readonly Person[], conditions: readonly string[], shownId: string | null): Person | null {
  const outcomes = evaluator.outcomes(product, conditions);
  const [only, second] = people;
  return (second ? outcomes && warnedMost(people, outcomes, shownId) : only) || null;
}
