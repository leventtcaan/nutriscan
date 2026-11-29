import { router, usePreventRemove } from 'expo-router';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { useLocalPreferences } from '../src/state/localPreferences';

export default function Settings() {
  const { erasing } = useLocalPreferences();
  usePreventRemove(erasing, () => {});

  return (
    <SettingsScreen onProfile={() => router.dismissTo('/')} onInformation={() => router.push('/information')} />
  );
}
