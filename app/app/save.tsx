import { router } from 'expo-router';
import { SaveScreen } from '../src/features/pantry/SaveScreen';

export default function Save() {
  return <SaveScreen onSaved={() => router.dismissTo('/')} onCancel={router.back} />;
}
