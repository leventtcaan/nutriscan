import type { Outcome } from '../../api/types';
import { t } from '../../i18n';
import type { Person } from '../../state/people';
import { worstFor } from '../pantry/evaluations';
import { shortConditionName } from '../results/resultsModel';
import { isOld, type Product } from '../pantry/pantryStore';

export interface ListItem {
  product: Product;
  /** Null when the service has not answered. */
  outcome: Outcome | null;
  old: boolean;
  /** The conditions behind the outcome. */
  reasons: { conditionId: string; reason: string; amount: boolean }[];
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
  reasons: (product: Product, outcome: Outcome) => ListItem['reasons'],
  now = Date.now(),
): ShoppingList {
  const list: ShoppingList = { buy: [], careful: [], check: [], leftOut: 0 };
  for (const product of products.filter(({ shelf }) => shelf === 'buy')) {
    const outcome = worstFor(person, outcomes(product));
    const old = isOld(product, now);
    const why = outcome === 'CAUTION' || outcome === 'UNVERIFIED' ? reasons(product, outcome) : [];
    const item = { product, outcome, old, reasons: why };
    if (outcome === 'NOT_SUITABLE') list.leftOut += 1;
    else if (old || outcome === null || outcome === 'UNVERIFIED') list.check.push(item);
    else if (outcome === 'CAUTION') list.careful.push(item);
    else list.buy.push(item);
  }
  return list;
}

/** A number stands next to a condition somewhere, so the paper has to say what kind of limit it was compared with. */
export const hasAmount = ({ buy, careful, check }: ShoppingList) => (
  [...buy, ...careful, ...check].some(({ reasons }) => reasons.some(({ amount }) => amount))
);

export const isEmpty = ({ buy, careful, check }: ShoppingList) => buy.length + careful.length + check.length === 0;

/** "Laktoz: süt görünmüyor, kesin değil". With the name hidden the condition goes too: it is about that person. */
export function reasonLines({ reasons }: ListItem, named: boolean, names: (id: string) => string = (id) => shortConditionName(id, '')): string[] {
  return [...new Set(reasons.map(({ conditionId, reason }) => {
    const name = named && names(conditionId);
    return name ? `${name}: ${reason}` : reason;
  }))];
}

export function itemDetails({ product, outcome }: ListItem): string {
  const date = new Date(product.checkedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  return [
    outcome ? t(`outcome.${outcome}`) : t('list.noAnswer'),
    t('list.lookedOn', { date }),
  ].join(t('results.separator'));
}

/** The list as plain text, for a phone or build that cannot make the picture. */
export function listText(list: ShoppingList, { title, notice, named = false, names, now = Date.now() }: {
  title: string; notice: string | null; named?: boolean; names?: (id: string) => string; now?: number;
}): string {
  const { buy, careful, check } = list;
  const lines = (items: ListItem[]) => items.map((item) => {
    const why = reasonLines(item, named, names).join('; ');
    return `- ${item.product.name}${t('results.separator')}${itemDetails(item)}${why && ` (${why})`}`;
  });
  return [
    title,
    ...lines(buy),
    ...(careful.length > 0 ? ['', t('list.careful'), ...lines(careful)] : []),
    ...(check.length > 0 ? ['', t('list.check'), ...lines(check)] : []),
    '',
    ...(hasAmount(list) ? [t('results.limitNote')] : []),
    t('list.reminder'),
    ...(notice ? [notice] : []),
    `NutriScan${t('results.separator')}${shortDate(now)}`,
  ].join('\n');
}

export function shortDate(time: number): string {
  return new Date(time).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
}
