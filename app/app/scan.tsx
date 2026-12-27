import { Redirect, router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CameraScreen } from '../src/features/scan/CameraScreen';
import { useTrip } from '../src/state/trip';
import { setScan } from '../src/features/scan/scanStore';
import { readyPeople, unfinishedPeople } from '../src/state/people';
import { useSession } from '../src/state/session';

export default function Scan() {
  const kept = useTrip().length;
  const session = useSession();
  if (readyPeople(session).length === 0) {
    const unfinished = unfinishedPeople(session);
    const person = unfinished.find(({ id }) => id === session.personId) ?? unfinished[0];
    return <Redirect href={person ? { pathname: '/profile', params: { from: 'scan', person: person.id } } : '/who'} />;
  }
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      {/* `replace`: the camera must not keep running behind the results. */}
      <CameraScreen
        kept={kept}
        onScanned={(result) => {
          setScan(result);
          router.replace('/results');
        }}
        onWrite={() => router.replace('/review?new=1')}
        onClose={() => router.dismissTo('/')}
      />
    </>
  );
}
