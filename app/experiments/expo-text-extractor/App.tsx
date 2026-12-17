import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OcrTrialScreen } from './src/OcrTrialScreen';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <OcrTrialScreen />
    </SafeAreaProvider>
  );
}
