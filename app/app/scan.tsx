import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { leave } from '../src/components/sections';
import { CameraScreen } from '../src/features/scan/CameraScreen';
import { openRecognised } from '../src/features/products/identify';
import { TABLE_FIELDS } from '../src/features/scan/types';
import { useTrip } from '../src/state/trip';
import { setScan } from '../src/features/scan/scanStore';
import { readyPeople, unfinishedPeople } from '../src/state/people';
import { useSession } from '../src/state/session';

export default function Scan() {
  const kept = useTrip().length;
  const { table: wanted } = useLocalSearchParams<{ table?: string }>();
  const field = TABLE_FIELDS.find((item) => item === wanted);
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
        kept={field ? 0 : kept}
        last={session.pack ? { barcode: session.pack.barcode, again: session.retakeOf !== null || session.stored?.opened === false, pack: session.pack } : undefined}
        table={field && { field, onRead: ({ value, basis }) => router.dismissTo({
          // `at` makes every reading a new one, also when it finds the same number again.
          pathname: '/value/[field]', params: { field, read: value, basis, at: String(Date.now()) },
        }) }}
        onScanned={(result) => {
          setScan(result);
          router.replace('/results');
        }}
        onRecognised={field ? undefined : (product) => {
          openRecognised(product);
          router.replace('/results');
        }}
        onWrite={() => (field ? router.back() : router.replace('/review?new=1'))}
        onClose={leave}
      />
    </>
  );
}
