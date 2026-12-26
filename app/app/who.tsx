import { router, useLocalSearchParams } from 'expo-router';
import { WhoScreen } from '../src/features/profile/WhoScreen';

export default function Who() {
  // On the first launch there is nothing to go back to.
  const { change } = useLocalSearchParams<{ change?: string }>();
  return <WhoScreen onDone={() => router.push('/profile')} onBack={change ? router.back : undefined} />;
}
