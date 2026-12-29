import type { TripItem } from '../../state/trip';
import { readFrom } from '../results/outcomeExplanation';
import type { Asked } from './evaluations';
import { titleFrom } from './title';

/** A product from the history in the form the evaluator takes. */
export const tripProduct = ({ id, draft, unread, pack, record, at, favourite }: TripItem): Asked => ({
  ...draft, id, name: pack?.name ?? titleFrom(draft.ingredientsText), shelf: favourite ? 'buy' : 'seen', checkedAt: at, complete: !unread, photo: null, picture: pack?.picture ?? undefined,
  from: readFrom(record),
});
