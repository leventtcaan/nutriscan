import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { ConditionListScreen } from '../src/features/conditions/ConditionListScreen';

export default function Index() {
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1 }}>
      <ConditionListScreen client={api} />
    </SafeAreaView>
  );
}
