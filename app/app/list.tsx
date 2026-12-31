import { router, useLocalSearchParams } from 'expo-router';
import { openSection } from '../src/components/sections';
import { ListScreen } from '../src/features/share/ListScreen';

export default function List() {
  const { person } = useLocalSearchParams<{ person?: string }>();
  return <ListScreen personId={person} onClose={router.back} onPantry={() => openSection('history')} />;
}
