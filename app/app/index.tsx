import { router, useIsFocused } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileScreen } from '../src/features/profile/ProfileScreen';

export default function Index() {
  const focused = useIsFocused();
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1 }}>
      {focused && <ProfileScreen onContinue={() => router.push('/review')} />}
    </SafeAreaView>
  );
}
