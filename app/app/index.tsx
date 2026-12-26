import { Redirect, router } from 'expo-router';
import { HomeScreen } from '../src/features/home/HomeScreen';
import { startWithoutPhoto } from '../src/features/results/photo';
import { useSession } from '../src/state/session';

export default function Index() {
  const { selected } = useSession();
  if (selected.length === 0) return <Redirect href="/who" />;
  return (
    <HomeScreen
      onScan={() => router.push('/scan')}
      onType={() => {
        startWithoutPhoto();
        router.push('/review');
      }}
      onPerson={() => router.push('/who?change=1')}
      onSettings={() => router.push('/settings')}
    />
  );
}
