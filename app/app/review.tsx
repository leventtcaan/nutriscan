import { router, useLocalSearchParams } from 'expo-router';
import { useLayoutEffect, useState } from 'react';
import { startWithoutPhoto } from '../src/features/results/photo';
import { TextScreen } from '../src/features/review/TextScreen';

/** `?new=1` starts an empty product; the scan screen uses it for "Elle yaz". */
export default function Review() {
  const { new: fresh } = useLocalSearchParams<{ new?: string }>();
  const [ready, setReady] = useState(!fresh);
  // Before the first paint, so the previous product's text never shows; not during render, because other screens listen.
  useLayoutEffect(() => {
    if (ready) return;
    startWithoutPhoto();
    setReady(true);
  }, [ready]);
  return ready ? <TextScreen onBack={router.back} onSubmit={() => router.dismissTo('/results')} /> : null;
}
