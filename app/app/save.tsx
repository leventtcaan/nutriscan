import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { getSession } from '../src/state/session';
import { removeFromTrip } from '../src/state/trip';
import { SaveScreen } from '../src/features/pantry/SaveScreen';

export default function Save() {
  const [saving, setSaving] = useState(false);
  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !saving }} />
      <SaveScreen onSaved={() => {
          removeFromTrip(getSession().tripId);
          router.dismissTo('/');
        }} onSaving={setSaving} onCancel={router.back} />
    </>
  );
}
