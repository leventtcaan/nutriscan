import { router, useLocalSearchParams } from 'expo-router';
import { WhoScreen } from '../src/features/profile/WhoScreen';

export default function Who() {
  // On the first launch there is nothing to go back to.
  const { add } = useLocalSearchParams<{ add?: string }>();
  return add
    // Replaced, so going back from the conditions does not offer to add the same person again.
    ? <WhoScreen adding onDone={() => router.replace('/profile?from=family')} onBack={router.back} />
    : <WhoScreen onDone={() => router.push('/profile')} />;
}
