import { router, useLocalSearchParams } from 'expo-router';
import { WhyScreen } from '../../src/features/why/WhyScreen';

const back = () => router.dismissTo('/results');

export default function Why() {
  const { conditionId } = useLocalSearchParams<{ conditionId: string }>();
  return (
    <WhyScreen
      conditionId={conditionId}
      onBack={back}
      onSelect={(next) => router.setParams({ conditionId: next })}
      onAsk={() => router.push('/ask')}
      onEditNutrient={(field) => router.push({ pathname: '/value/[field]', params: { field } })}
    />
  );
}
