import { router } from 'expo-router';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { usePreventRemove } from '../src/navigation';
import { useLocalPreferences } from '../src/state/localPreferences';

export default function Settings() {
  const { erasing } = useLocalPreferences();
  usePreventRemove(erasing, () => {});

  return (
    <SettingsScreen
      onBack={() => (router.canGoBack() ? router.back() : router.dismissTo('/me'))}
      onGuide={() => router.push('/outcomes')}
      onSources={() => router.push('/sources')}
      onPrivacy={() => router.push('/privacy')}
      onTour={() => router.push('/tour')}
      onAbout={() => router.push('/about')}
    />
  );
}
