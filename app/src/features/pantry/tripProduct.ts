import type { TripItem } from '../../state/trip';
import type { Product } from './pantryStore';
import { titleFrom } from './title';

/** A product from the history in the form the evaluator takes. */
export const tripProduct = ({ id, draft, unread, pack, at, favourite }: TripItem): Product => ({
  ...draft, id, name: pack?.name ?? titleFrom(draft.ingredientsText), shelf: favourite ? 'buy' : 'seen', checkedAt: at, complete: !unread, photo: null, picture: pack?.picture ?? undefined,
});
