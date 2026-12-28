import { Redirect, router } from 'expo-router';
import { openSection } from '../src/components/sections';
import { HomeScreen } from '../src/features/home/HomeScreen';
import { openFromTrip } from '../src/features/results/photo';
import { scanNew, typeNew } from '../src/features/results/startScan';
import { useIsFocused } from '../src/navigation';
import { readyPeople, useReadyPerson } from '../src/state/people';
import { useSession } from '../src/state/session';

export default function Index() {
  const session = useSession();
  useReadyPerson(useIsFocused());
  if (session.selected.length === 0) {
    if (readyPeople(session).length > 0) return null;
    // A family without conditions goes on in "Aile"; the first-launch page would replace it.
    return <Redirect href={session.people.length > 1 ? '/family' : '/who'} />;
  }
  return (
    <HomeScreen
      onScan={scanNew}
      onType={typeNew}
      onOpen={(id) => router.push({ pathname: '/pantry/[id]', params: { id } })}
      onOpenTrip={(item) => {
        openFromTrip(item);
        router.push('/results');
      }}
      onSection={openSection}
      onHistory={(filter) => router.push(filter ? { pathname: '/history', params: { filter } } : '/history')}
    />
  );
}
