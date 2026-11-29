import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import { resetDraft } from '../src/state/session';

export default function Results() {
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1 }}>
      <ResultsScreen onNavigate={(to) => {
        if (to.screen === 'review') {
          // dismissTo pops back to the existing review screen instead of stacking a new one above the result.
          router.dismissTo({ pathname: '/review', params: to.focusField ? { focus: to.focusField } : {} });
        } else if (to.screen === 'why') {
          router.push({ pathname: '/results/[conditionId]', params: { conditionId: to.conditionId } });
        } else if (to.screen === 'profile') {
          router.dismissTo('/');
        } else {
          resetDraft();
          router.dismissTo('/review');
        }
      }} />
    </SafeAreaView>
  );
}
