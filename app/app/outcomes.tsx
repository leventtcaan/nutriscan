import { router } from 'expo-router';
import { OutcomeGuideScreen } from '../src/features/settings/GuideScreens';

export default function OutcomeGuide() {
  return <OutcomeGuideScreen onBack={router.back} />;
}
