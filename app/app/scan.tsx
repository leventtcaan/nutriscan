import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CameraScreen } from '../src/features/scan/CameraScreen';
import { setScan } from '../src/features/scan/scanStore';

export default function Scan() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      {/* `replace`: the camera must not keep running behind the results. */}
      <CameraScreen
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
