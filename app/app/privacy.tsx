import { router } from 'expo-router';
import { PrivacyScreen } from '../src/features/settings/SettingsScreen';

export default function Privacy() {
  return <PrivacyScreen onBack={router.back} />;
}
