import { router } from 'expo-router';
import { type Destination, ResultsScreen } from '../src/features/results/ResultsScreen';

function open(to: Destination) {
  switch (to.screen) {
    case 'text':
      return router.push('/review');
    case 'value':
      return router.push({ pathname: '/value/[field]', params: { field: to.field } });
    case 'why':
      return router.push({ pathname: '/results/[conditionId]', params: { conditionId: to.conditionId } });
    case 'profile':
      return router.push({ pathname: '/profile', params: { from: 'results' } });
    case 'home':
      return router.dismissTo('/');
    case 'new':
      // Home stays underneath, so closing the camera never lands on the result of the previous product.
      router.dismissTo('/');
      return router.push('/scan');
  }
}

export default function Results() {
  return <ResultsScreen onNavigate={open} />;
}
