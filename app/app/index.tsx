import { Redirect, router } from 'expo-router';
import { PantryScreen } from '../src/features/pantry/PantryScreen';
import { startWithoutPhoto } from '../src/features/results/photo';
import { readyPeople, useReadyPerson } from '../src/state/people';
import { replaceStored, useSession } from '../src/state/session';

const open = (id: string) => router.push({ pathname: '/pantry/[id]', params: { id } });

export default function Index() {
  const session = useSession();
  useReadyPerson();
  if (session.selected.length === 0) return readyPeople(session).length > 0 ? null : <Redirect href="/who" />;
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
      onSection={() => router.push('/family')}
    />
  );
}
