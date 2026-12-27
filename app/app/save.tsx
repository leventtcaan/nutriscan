import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { SaveScreen } from '../src/features/pantry/SaveScreen';

export default function Save() {
  const [saving, setSaving] = useState(false);
  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !saving }} />
      <SaveScreen onSaved={() => router.dismissTo('/')} onSaving={setSaving} onCancel={router.back} />
    </>
  );
}
