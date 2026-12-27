import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { canReadLabels } from '../../modules/label-ocr';
import { NUTRITION_FIELDS } from '../../src/features/review/reviewModel';
import { TABLE_FIELDS } from '../../src/features/scan/types';
import { ValueScreen } from '../../src/features/review/ValueScreen';

export default function Value() {
  const { field, read, basis, at } = useLocalSearchParams<{ field: string; read?: string; basis?: string; at?: string }>();
  const known = NUTRITION_FIELDS.find(({ key }) => key === field && key !== 'energy_kcal');
  if (!known) return <Redirect href="/" />;
  return <ValueScreen
    key={at}
    field={known.key}
    read={read ? { value: read, basis: basis === 'per_100ml' ? 'per_100ml' : 'per_100g' } : undefined}
    onPhoto={canReadLabels && TABLE_FIELDS.some((item) => item === known.key) ? () => router.push({ pathname: '/scan', params: { table: known.key } }) : undefined}
    onBack={router.back} onDone={() => router.dismissTo('/results')} />;
}
