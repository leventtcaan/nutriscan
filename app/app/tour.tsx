import { router } from 'expo-router';
import { WelcomeScreen } from '../src/features/settings/WelcomeScreen';

export default function Tour() {
  return <WelcomeScreen onDone={() => router.back()} />;
}
