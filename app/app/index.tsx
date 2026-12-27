import { Redirect, router } from 'expo-router';
import { openSection } from '../src/components/sections';
import { PantryScreen } from '../src/features/pantry/PantryScreen';
import { useIsFocused } from '../src/navigation';
import { openFromTrip, startWithoutPhoto } from '../src/features/results/photo';
import { readyPeople, useReadyPerson } from '../src/state/people';
import { replaceStored, useSession } from '../src/state/session';

const open = (id: string) => router.push({ pathname: '/pantry/[id]', params: { id } });

export default function Index() {
  const session = useSession();
  useReadyPerson(useIsFocused());
  if (session.selected.length === 0) {
    if (readyPeople(session).length > 0) return null;
    // A family without conditions goes on in "Aile"; the first-launch page would replace it.
    return <Redirect href={session.people.length > 1 ? '/family' : '/who'} />;
  }
  return (
    <PantryScreen
      onScan={() => {
        // From here it is always another product, whatever was open before.
        replaceStored(null);
        router.push('/scan');
      }}
      onType={() => {
        replaceStored(null);
        startWithoutPhoto();
        router.push('/review');
      }}
      onOpen={open}
      onOpenTrip={(item) => {
        openFromTrip(item);
        router.push('/results');
      }}
      onSend={(person) => router.push(person ? { pathname: '/list', params: { person } } : '/list')}
      onSection={openSection}
    />
  );
}
