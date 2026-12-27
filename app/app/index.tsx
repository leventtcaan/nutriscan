import { Redirect, router } from 'expo-router';
import { PantryScreen } from '../src/features/pantry/PantryScreen';
import { startWithoutPhoto } from '../src/features/results/photo';
import { replaceStored, useSession } from '../src/state/session';

const open = (id: string) => router.push({ pathname: '/pantry/[id]', params: { id } });

export default function Index() {
  const { selected } = useSession();
  if (selected.length === 0) return <Redirect href="/who" />;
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
      onPerson={() => router.push('/who?change=1')}
      onSettings={() => router.push('/settings')}
    />
  );
}
