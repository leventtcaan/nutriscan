import { router, useLocalSearchParams } from 'expo-router';
import { WordScreen } from '../../src/features/notebook/WordScreen';

export default function Word() {
  const { word, condition } = useLocalSearchParams<{ word: string; condition: string }>();
  return (
    <WordScreen
      conditionId={condition}
      word={word}
      onBack={router.back}
      onProduct={(id) => router.push({ pathname: '/pantry/[id]', params: { id } })}
    />
  );
}
