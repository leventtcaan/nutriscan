import { router, useLocalSearchParams } from 'expo-router';
import { leave, openSection } from '../src/components/sections';
import { FamilyScreen } from '../src/features/family/FamilyScreen';
import { scanNew } from '../src/features/results/startScan';
import { unfinishedPeople } from '../src/state/people';
import { getSession } from '../src/state/session';

export default function Family() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  return (
    <FamilyScreen
      onBack={from === 'results' ? leave : undefined}
      onPerson={(id) => {
        if (unfinishedPeople(getSession()).some((person) => person.id === id)) {
          router.push({ pathname: '/profile', params: { from: 'family', person: id } });
        } else {
          router.push({ pathname: '/person/[id]', params: { id } });
        }
      }}
      onAdd={() => router.push('/who?add=1')}
      onGuest={() => router.push('/guest')}
      onSection={openSection}
      onScan={scanNew}
    />
  );
}
