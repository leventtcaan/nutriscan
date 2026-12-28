import type { TripItem } from '../../state/trip';
import type { Product } from './pantryStore';
import { titleFrom } from './title';

/** A product looked at today in the form the evaluator takes. It has no shelf or saved photo yet. */
export const tripProduct = ({ id, draft, unread, pack }: TripItem): Product => ({
  ...draft, id, name: pack?.name ?? titleFrom(draft.ingredientsText), shelf: 'buy', checkedAt: 0, complete: !unread, photo: null, picture: pack?.picture ?? undefined,
});
