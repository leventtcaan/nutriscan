import { router } from 'expo-router';
import { WhoScreen } from '../src/features/profile/WhoScreen';

export default function Who() {
  return <WhoScreen onDone={() => router.push('/profile')} onBack={router.canGoBack() ? router.back : undefined} />;
}
