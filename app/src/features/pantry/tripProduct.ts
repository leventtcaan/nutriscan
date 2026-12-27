import type { TripItem } from '../../state/trip';
import type { Product } from './pantryStore';

/** A product looked at today in the form the evaluator takes. It has no shelf, name or saved photo yet. */
export const tripProduct = ({ id, draft, unread }: TripItem): Product => ({
  ...draft, id, name: '', shelf: 'buy', checkedAt: 0, complete: !unread, photo: null,
});
