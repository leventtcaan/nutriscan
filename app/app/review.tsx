import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { startWithoutPhoto } from '../src/features/results/photo';
import { TextScreen } from '../src/features/review/TextScreen';

/** `?new=1` starts an empty product; the scan screen uses it for "Elle yaz". */
export default function EditText() {
  const { new: fresh } = useLocalSearchParams<{ new?: string }>();
  // Once, before the first paint, so the previous product's text never shows.
  useState(() => {
    if (fresh) startWithoutPhoto();
  });
  return <TextScreen onBack={router.back} onSubmit={() => router.dismissTo('/results')} />;
}
