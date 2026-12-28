import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ProfileScreen } from '../src/features/profile/ProfileScreen';
import { getSession, requestAgain } from '../src/state/session';

export default function Profile() {
  const { from, person } = useLocalSearchParams<{ from?: string; person?: string }>();
  // Fixed when the page opens: what is chosen here belongs to this person, whoever becomes active later.
  const [personId] = useState(() => person ?? getSession().personId ?? undefined);
  return (
    <ProfileScreen
      personId={personId}
      setup={!from}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/who'))}
      onContinue={() => {
        if (from === 'results') {
          requestAgain();
          router.dismissTo('/results');
        } else if (from === 'person') {
          router.back();
        } else if (from === 'scan') {
          router.replace('/scan');
        } else {
          router.dismissTo(from === 'family' ? '/family' : '/');
        }
      }}
    />
  );
}
