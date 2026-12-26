import { router, usePreventRemove } from 'expo-router';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { useLocalPreferences } from '../src/state/localPreferences';

export default function Settings() {
  const { erasing } = useLocalPreferences();
  usePreventRemove(erasing, () => {});

  return (
    <SettingsScreen
      onBack={() => router.dismissTo('/')}
      onPerson={() => router.push('/who?change=1')}
      onConditions={() => router.push('/profile')}
      onPrivacy={() => router.push('/privacy')}
      onAbout={() => router.push('/about')}
    />
  );
}
