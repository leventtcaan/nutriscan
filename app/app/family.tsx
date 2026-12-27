import { router } from 'expo-router';
import { openSection } from '../src/components/sections';
import { FamilyScreen } from '../src/features/family/FamilyScreen';
import { replaceStored } from '../src/state/session';

export default function Family() {
  return (
    <FamilyScreen
      onPerson={(id) => router.push({ pathname: '/person/[id]', params: { id } })}
      onAdd={() => router.push('/who?add=1')}
      onSettings={() => router.push('/settings')}
      onSection={openSection}
      onScan={() => {
        replaceStored(null);
        router.push('/scan');
      }}
    />
  );
}
