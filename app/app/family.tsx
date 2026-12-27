import { router } from 'expo-router';
import { openSection } from '../src/components/sections';
import { FamilyScreen } from '../src/features/family/FamilyScreen';
import { unfinishedPeople } from '../src/state/people';
import { getSession, replaceStored } from '../src/state/session';

export default function Family() {
  return (
    <FamilyScreen
      onPerson={(id) => {
        if (unfinishedPeople(getSession()).some((person) => person.id === id)) {
          router.push({ pathname: '/profile', params: { from: 'family', person: id } });
        } else {
          router.push({ pathname: '/person/[id]', params: { id } });
        }
      }}
      onAdd={() => router.push('/who?add=1')}
      onGuest={() => router.push('/guest')}
      onSettings={() => router.push('/settings')}
      onSection={openSection}
      onScan={() => {
        replaceStored(null);
        router.push('/scan');
      }}
    />
  );
}
