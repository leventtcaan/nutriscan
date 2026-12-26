import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { NUTRITION_FIELDS } from '../../src/features/review/reviewModel';
import { ValueScreen } from '../../src/features/review/ValueScreen';

export default function Value() {
  const { field } = useLocalSearchParams<{ field: string }>();
  const known = NUTRITION_FIELDS.find(({ key }) => key === field && key !== 'energy_kcal');
  if (!known) return <Redirect href="/" />;
  return <ValueScreen field={known.key} onBack={router.back} onDone={() => router.dismissTo('/results')} />;
}
