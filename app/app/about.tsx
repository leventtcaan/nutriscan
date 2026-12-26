import { router } from 'expo-router';
import { AboutScreen } from '../src/features/settings/SettingsScreen';

export default function About() {
  return <AboutScreen onBack={router.back} />;
}
