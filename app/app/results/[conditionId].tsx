import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WhyScreen } from '../../src/features/why/WhyScreen';

export default function Why() {
  const { conditionId } = useLocalSearchParams<{ conditionId: string }>();
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1 }}>
      <WhyScreen
        conditionId={conditionId}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        onEditNutrient={(focus) => router.dismissTo({ pathname: '/review', params: { focus } })}
      />
    </SafeAreaView>
  );
}
