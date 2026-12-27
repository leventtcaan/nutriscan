import { router } from 'expo-router';
import { ReplyScreen } from '../src/features/guest/ReplyScreen';

export default function Reply() {
  return <ReplyScreen onBack={router.back} />;
}
