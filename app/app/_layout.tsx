import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { Button } from '../src/components/Button';
import { PreferencesStartup } from '../src/features/settings/InformationScreen';
import { t } from '../src/i18n';
import { LocalPreferencesProvider, useLocalPreferences } from '../src/state/localPreferences';
import { useTheme } from '../src/theme';

function Navigation() {
  const { colors } = useTheme();
  const { status, erasing } = useLocalPreferences();
  if (status === 'loading' || status === 'error') return <PreferencesStartup />;

  const accepted = status === 'accepted';
  return (
    <Stack screenOptions={{
      animation: 'none',
      headerStyle: { backgroundColor: colors.background },
      headerTintColor: colors.text,
      headerShadowVisible: false,
      headerBackVisible: false,
      headerLeft: ({ canGoBack }) => canGoBack
        ? <Button label={t('common.back')} variant="text" onPress={() => router.back()} disabled={erasing} />
        : null,
      contentStyle: { backgroundColor: colors.background },
    }}>
      <Stack.Protected guard={accepted}>
        <Stack.Screen name="index" options={{
          title: t('profile.title'),
          headerRight: () => <Button label={t('settings.title')} variant="text" onPress={() => router.push('/settings')} />,
        }} />
        <Stack.Screen name="review" options={{ title: t('review.title') }} />
        <Stack.Screen name="results" options={{ title: t('results.title') }} />
        <Stack.Screen name="results/[conditionId]" options={{ title: t('why.title') }} />
        <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
        <Stack.Screen name="information" options={{ title: t('information.title') }} />
      </Stack.Protected>
      <Stack.Protected guard={!accepted}>
        <Stack.Screen name="onboarding" options={{ title: t('information.title') }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const { isDark } = useTheme();
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <LocalPreferencesProvider>
        <Navigation />
      </LocalPreferencesProvider>
    </SafeAreaProvider>
  );
}
