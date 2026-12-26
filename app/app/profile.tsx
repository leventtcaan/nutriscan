import { router, useLocalSearchParams } from 'expo-router';
import { ProfileScreen } from '../src/features/profile/ProfileScreen';
import { requestAgain } from '../src/state/session';

export default function Profile() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  return (
    <ProfileScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/who'))}
      onContinue={() => {
        if (from === 'results') {
          requestAgain();
          router.dismissTo('/results');
        } else if (from === 'person') {
          router.back();
        } else {
          router.dismissTo(from === 'family' ? '/family' : '/');
        }
      }}
    />
  );
}
