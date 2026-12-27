import type { Outcome } from '../../api/types';
import { t } from '../../i18n';
import type { Person } from '../../state/people';
import { worstFor } from '../pantry/evaluations';
import { isOld, type Product } from '../pantry/pantryStore';

export interface ListItem {
  product: Product;
  /** Null when the service has not answered. */
  outcome: Outcome | null;
  old: boolean;
}

export interface ShoppingList {
  buy: ListItem[];
  careful: ListItem[];
  /** Old, unverified or unanswered: the shopper has to read the label again. */
  check: ListItem[];
  /** On the shelf, but not suitable for this person. */
  leftOut: number;
}

export function buildList(
  products: readonly Product[],
  person: Pick<Person, 'conditions'>,
  outcomes: (product: Product) => Parameters<typeof worstFor>[1],
  now = Date.now(),
): ShoppingList {
  const list: ShoppingList = { buy: [], careful: [], check: [], leftOut: 0 };
  for (const product of products.filter(({ shelf }) => shelf === 'buy')) {
    const outcome = worstFor(person, outcomes(product));
    const old = isOld(product, now);
    const item = { product, outcome, old };
    if (outcome === 'NOT_SUITABLE') list.leftOut += 1;
    else if (old || outcome === null || outcome === 'UNVERIFIED') list.check.push(item);
    else if (outcome === 'CAUTION') list.careful.push(item);
    else list.buy.push(item);
  }
  return list;
}

export const isEmpty = ({ buy, careful, check }: ShoppingList) => buy.length + careful.length + check.length === 0;

/** The list as plain text, for a phone or build that cannot make the picture. */
export function listText({ buy, careful, check }: ShoppingList, { title, notice, now = Date.now() }: { title: string; notice: string | null; now?: number }): string {
  const lines = (items: ListItem[]) => items.map(({ product }) => `- ${product.name}`);
  return [
    title,
    ...lines(buy),
    ...(careful.length > 0 ? ['', t('list.careful'), ...lines(careful)] : []),
    ...(check.length > 0 ? ['', t('list.check'), ...lines(check)] : []),
    '',
    t('list.reminder'),
    ...(notice ? [notice] : []),
    `NutriScan · ${shortDate(now)}`,
  ].join('\n');
}

const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export function shortDate(time: number): string {
  const date = new Date(time);
  return `${date.getDate()} ${months[date.getMonth()]}`;
}
