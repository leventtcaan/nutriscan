import { router } from 'expo-router';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { usePreventRemove } from '../src/navigation';
import { useLocalPreferences } from '../src/state/localPreferences';

export default function Settings() {
  const { erasing } = useLocalPreferences();
  usePreventRemove(erasing, () => {});

  return (
    <SettingsScreen
      onBack={() => router.back()}
      onPrivacy={() => router.push('/privacy')}
      onAbout={() => router.push('/about')}
    />
  );
}
