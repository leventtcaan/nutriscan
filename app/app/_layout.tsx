import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { forgetPhoto } from '../modules/label-ocr';
import { catalogueFiles, deviceFiles, settingsFile, tripFiles } from '../src/features/pantry/deviceFiles';
import { connectPantry } from '../src/features/pantry/pantry';
import { createPantry } from '../src/features/pantry/pantryStore';
import { connectCatalogue, loadCatalogue } from '../src/features/products/catalogueStore';
import { connectScan } from '../src/features/results/photo';
import { locateText } from '../src/features/scan/locateText';
import { clearScan, getScan, setScan, useScan } from '../src/features/scan/scanStore';
import { PreferencesStartup } from '../src/features/settings/WelcomeScreen';
import { connectSettings } from '../src/state/settings';
import { connectTrip } from '../src/state/trip';
import { LocalPreferencesProvider, useLocalPreferences } from '../src/state/localPreferences';
import { useReducedMotion, useTheme } from '../src/theme';

connectSettings(settingsFile);
connectPantry(createPantry(deviceFiles));
connectCatalogue(catalogueFiles);
void loadCatalogue();
connectTrip(tripFiles, { onUnused: forgetPhoto });
connectScan({ useScan, getScan, setScan, clearScan, locateText });

function Navigation() {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const { status } = useLocalPreferences();
  if (status !== 'accepted' && status !== 'pending') return <PreferencesStartup />;

  const accepted = status === 'accepted';
  return (
    <Stack
      screenOptions={{ headerShown: false, animation: reduceMotion ? 'none' : 'default', contentStyle: { backgroundColor: colors.paper } }}
    >
      <Stack.Protected guard={accepted}>
        <Stack.Screen name="index" />
        {/* The sections swap in place, like tabs. */}
        <Stack.Screen name="history" options={{ animation: 'none' }} />
        <Stack.Screen name="me" options={{ animation: 'none' }} />
        <Stack.Screen name="compare" />
        <Stack.Screen name="notebook/index" />
        <Stack.Screen name="notebook/[word]" />
        <Stack.Screen name="family" options={{ animation: 'none' }} />
        <Stack.Screen name="person/[id]" />
        <Stack.Screen name="who" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="scan" />
        <Stack.Screen name="review" />
        {/* The photo carries over between these two, so the page itself must not slide. */}
        <Stack.Screen name="results" options={{ animation: reduceMotion ? 'none' : 'fade' }} />
        <Stack.Screen name="results/[conditionId]" options={{ animation: reduceMotion ? 'none' : 'fade' }} />
        <Stack.Screen name="value/[field]" />
        <Stack.Screen name="card/[id]" options={{ animation: reduceMotion ? 'none' : 'slide_from_bottom' }} />
        <Stack.Screen name="list" />
        <Stack.Screen name="visit/[id]" />
        <Stack.Screen name="guest" />
        <Stack.Screen name="reply" />
        <Stack.Screen name="save" />
        <Stack.Screen name="pantry/[id]" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="privacy" />
        <Stack.Screen name="about" />
        <Stack.Screen name="outcomes" />
        <Stack.Screen name="sources" />
        <Stack.Screen name="tour" />
      </Stack.Protected>
      <Stack.Protected guard={!accepted}>
        <Stack.Screen name="onboarding" />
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
