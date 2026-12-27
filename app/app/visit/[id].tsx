import { router, useLocalSearchParams } from 'expo-router';
import { VisitScreen } from '../../src/features/guest/VisitScreen';

export default function Visit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <VisitScreen id={id} onBack={router.back} />;
}
