import { router } from 'expo-router';
import { openSection } from '../src/components/sections';
import { MeScreen } from '../src/features/me/MeScreen';
import { scanNew } from '../src/features/results/startScan';
import { unfinishedPeople } from '../src/state/people';
import { getSession } from '../src/state/session';

export default function Me() {
  return (
    <MeScreen
      onSection={openSection}
      onScan={scanNew}
      onPerson={(id) => router.push(unfinishedPeople(getSession()).some((person) => person.id === id)
        ? { pathname: '/profile', params: { from: 'family', person: id } } : { pathname: '/person/[id]', params: { id } })}
      onHistory={(filter) => {
        // On top of this page, so going back returns to the numbers it was opened from.
        router.push({ pathname: '/history', params: { filter } });
      }}
      onWords={() => router.push('/notebook')}
      onSettings={() => router.push('/settings')}
      onOutcomes={() => router.push('/outcomes')}
    />
  );
}
