import { router } from 'expo-router';
import { GuestScreen } from '../src/features/guest/GuestScreen';

export default function Guest() {
  return <GuestScreen onBack={router.back} onAdded={() => router.dismissTo('/family')} />;
}
