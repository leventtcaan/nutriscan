import { router, useLocalSearchParams } from 'expo-router';
import { CardScreen } from '../../src/features/share/CardScreen';

export default function Card() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CardScreen id={id} onClose={router.back} />;
}
