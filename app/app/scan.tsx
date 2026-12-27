import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CameraScreen } from '../src/features/scan/CameraScreen';
import { TABLE_FIELDS } from '../src/features/scan/types';
import { useTrip } from '../src/state/trip';
import { setScan } from '../src/features/scan/scanStore';

export default function Scan() {
  const kept = useTrip().length;
  const { table: wanted } = useLocalSearchParams<{ table?: string }>();
  const field = TABLE_FIELDS.find((item) => item === wanted);
  const backToValue = (params: Record<string, string> = {}) => router.dismissTo({ pathname: '/value/[field]', params: { field: field!, ...params } });
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      {/* `replace`: the camera must not keep running behind the results. */}
      <CameraScreen
        kept={field ? 0 : kept}
        table={field && { field, onRead: ({ value, basis }) => backToValue({ read: value, basis }) }}
        onScanned={(result) => {
          setScan(result);
          router.replace('/results');
        }}
        onWrite={() => (field ? backToValue() : router.replace('/review?new=1'))}
        onClose={() => (field ? backToValue() : router.dismissTo('/'))}
      />
    </>
  );
}
