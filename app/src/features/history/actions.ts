import { Alert } from 'react-native';
import { t } from '../../i18n';
import { removeFromTrip, setTripFavourite } from '../../state/trip';
import { getPantry } from '../pantry/pantry';
import type { Entry } from './history';

type Target = Pick<Entry, 'id' | 'item'>;

const failed = () => Alert.alert(t('product.error'));

export function setFavourite({ id, item }: Target, favourite: boolean): void {
  if (item) setTripFavourite(id, favourite);
  else getPantry().update(id, { shelf: favourite ? 'buy' : 'seen' }).catch(failed);
}

export function confirmDelete({ id, item, product: { name } }: Entry): void {
  Alert.alert(t('product.removeTitle', { name }), t('product.removeBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('history.delete'), style: 'destructive', onPress: () => {
      if (item) removeFromTrip(id);
      else getPantry().remove(id).catch(failed);
    } },
  ]);
}
