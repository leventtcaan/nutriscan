import { router, useLocalSearchParams } from 'expo-router';
import { ListScreen } from '../src/features/share/ListScreen';

export default function List() {
  const { person } = useLocalSearchParams<{ person?: string }>();
  return <ListScreen personId={person} onClose={router.back} onPantry={() => { router.dismissTo('/'); router.push('/history'); }} />;
}
