import { router, useLocalSearchParams } from 'expo-router';
import { openFromTrip } from '../../src/features/results/photo';
import { WordScreen } from '../../src/features/notebook/WordScreen';
import { getTrip } from '../../src/state/trip';

export default function Word() {
  const { word, condition } = useLocalSearchParams<{ word: string; condition: string }>();
  return (
    <WordScreen
      conditionId={condition}
      word={word}
      onBack={router.back}
      onProduct={(id) => {
        const looked = getTrip().find((item) => item.id === id);
        if (looked) openFromTrip(looked);
        router.push(looked ? '/results' : { pathname: '/pantry/[id]', params: { id } });
      }}
    />
  );
}
