import { router, useLocalSearchParams } from 'expo-router';
import { CompareScreen } from '../src/features/compare/CompareScreen';
import { openFromTrip } from '../src/features/results/photo';

export default function Compare() {
  const { first, second } = useLocalSearchParams<{ first: string; second: string }>();
  return (
    <CompareScreen
      first={first}
      second={second}
      onBack={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))}
      onOpen={({ id, item }) => {
        if (!item) return router.push({ pathname: '/pantry/[id]', params: { id } });
        openFromTrip(item);
        return router.push('/results');
      }}
    />
  );
}
