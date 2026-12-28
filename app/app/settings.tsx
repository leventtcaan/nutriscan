import { router } from 'expo-router';
import { openSection } from '../src/components/sections';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { usePreventRemove } from '../src/navigation';
import { useLocalPreferences } from '../src/state/localPreferences';
import { replaceStored } from '../src/state/session';

export default function Settings() {
  const { erasing } = useLocalPreferences();
  usePreventRemove(erasing, () => {});

  return (
    <SettingsScreen
      onSection={openSection}
      onScan={() => {
        replaceStored(null);
        router.push('/scan');
      }}
      onGuide={() => router.push('/outcomes')}
      onSources={() => router.push('/sources')}
      onPrivacy={() => router.push('/privacy')}
      onTour={() => router.push('/tour')}
      onAbout={() => router.push('/about')}
    />
  );
}
