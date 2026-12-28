import type { RingField, RingValue } from '../nutrition/ring';
import { parseAmount } from '../review/reviewModel';
import type { Product } from '../pantry/pantryStore';

export interface CompareRow {
  field: RingField;
  first: string | null;
  second: string | null;
  /** Which of the two has less; null when they are equal, one is missing, or the two are not measured alike. */
  less: 'first' | 'second' | null;
}

const number = (raw: string | null) => {
  const amount = parseAmount(raw ?? '');
  return amount.ok ? amount.value : null;
};

/** 100 g of a biscuit and 100 ml of a drink are not the same amount of food, so then no side is called lower. */
export function compareRows(first: readonly RingValue[], second: readonly RingValue[], alike: boolean): CompareRow[] {
  return first.map(({ field, amount }, index) => {
    const other = second[index].amount;
    const [a, b] = [number(amount), number(other)];
    return { field, first: amount, second: other, less: !alike || a === null || b === null || a === b ? null : a < b ? 'first' : 'second' };
  });
}

export const measuredAlike = (first: Pick<Product, 'basis'>, second: Pick<Product, 'basis'>) => first.basis === second.basis;
