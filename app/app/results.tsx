import { router } from 'expo-router';
import { Alert } from 'react-native';
import { confirmReplacement, getPantry, updateStored } from '../src/features/pantry/pantry';
import { type Destination, ResultsScreen } from '../src/features/results/ResultsScreen';
import { t } from '../src/i18n';
import { useIsFocused } from '../src/navigation';
import { useReadyPerson } from '../src/state/people';
import { removeFromTrip } from '../src/state/trip';
import { getSession, replaceStored, retake } from '../src/state/session';

function open(to: Destination) {
  switch (to.screen) {
    case 'text':
      return router.push('/review');
    case 'value':
      return router.push({ pathname: '/value/[field]', params: { field: to.field } });
    case 'why':
      return router.push({ pathname: '/results/[conditionId]', params: { conditionId: to.conditionId } });
    case 'profile':
      // With several people it may be anyone's condition, so the family page shows them all.
      return getSession().people.length > 1 ? router.push('/family') : router.push({ pathname: '/profile', params: { from: 'results' } });
    case 'family':
      return router.push('/family');
    case 'home':
      return router.dismissTo('/');
    case 'save':
      return router.push('/save');
    case 'update': {
      const { stored } = getSession();
      const product = stored && getPantry().get().products.find(({ id }) => id === stored.id);
      if (!stored || !product) return Alert.alert(t('results.updateError'));
      const replace = () => {
        updateStored().then(() => {
          removeFromTrip(getSession().tripId);
          router.dismissTo('/');
        }, () => Alert.alert(t('results.updateError')));
      };
      if (stored.opened) replace();
      else confirmReplacement(product.name, () => {
        router.push({ pathname: '/save', params: { keepSeparateFrom: product.id } });
      }, replace);
      return undefined;
    }
    case 'new':
      replaceStored(null);
      router.dismissTo('/');
      return router.push('/scan');
    case 'retake':
      retake();
      // Home stays underneath, so closing the camera never lands on the result of the previous product.
      router.dismissTo('/');
      return router.push('/scan');
  }
}

export default function Results() {
  useReadyPerson(useIsFocused());
  return <ResultsScreen onNavigate={open} />;
}
