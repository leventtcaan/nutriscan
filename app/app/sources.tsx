import { router } from 'expo-router';
import { SourcesScreen } from '../src/features/settings/GuideScreens';

export default function Sources() {
  return <SourcesScreen onBack={router.back} />;
}
