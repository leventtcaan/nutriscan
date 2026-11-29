import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ReviewScreen } from '../src/features/review/ReviewScreen';

export default function Review() {
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1 }}>
      <ReviewScreen focusField={focus} onSubmit={() => router.push('/results')} />
    </SafeAreaView>
  );
}
