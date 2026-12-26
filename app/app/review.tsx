import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '../src/navigation';
import { ReviewScreen } from '../src/features/review/ReviewScreen';

export default function Review() {
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const focused = useIsFocused();
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1 }}>
      {focused && (
        <ReviewScreen
          key={focus}
          focusField={focus}
          onSubmit={() => {
            if (focus) router.setParams({ focus: undefined });
            router.push('/results');
          }}
        />
      )}
    </SafeAreaView>
  );
}
