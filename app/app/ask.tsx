import { router } from 'expo-router';
import { AskScreen } from '../src/features/ask/AskScreen';

export default function Ask() {
  return <AskScreen onBack={router.back} />;
}
