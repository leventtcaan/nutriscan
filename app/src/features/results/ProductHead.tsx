import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { ApiClient } from '../../api/client';
import type { KnownProduct } from '../../api/types';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { SourceRow } from './SourceRow';
import { spacing, typography, useTheme } from '../../theme';
import { PackPicture } from '../pantry/Pack';
import { useMissingList } from '../products/findList';
import { saysBrand } from '../products/identify';

/** The product as it stands on the shelf: its picture and its name, so one look says that this is the right one. */
export function ProductHead({ name, brand, picture }: { name: string; brand?: string | null; picture: string | null }) {
  const { colors } = useTheme();
  return (
    <View testID="product-head" style={styles.head}>
      <PackPicture name="" uri={picture} size={92} />
      <View style={styles.fill}>
        {!saysBrand(name, brand) && <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[typography.note, { color: colors.muted }]}>{brand}</Text>}
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} numberOfLines={4} style={[typography.section, { color: colors.text }]}>{name}</Text>
      </View>
    </View>
  );
}

/** Of a product known by its name alone: its ingredients are on their way, or nobody has them. */
export function RecordNotice({ record, client }: { record: KnownProduct; client?: ApiClient }) {
  const { colors } = useTheme();
  const seeking = useMissingList(record, client);
  return (
    <View testID="record">
      <View accessibilityLiveRegion="polite" style={styles.record}>
        {seeking && <ActivityIndicator color={colors.accent} />}
        <Text style={[typography.body, styles.fill, { color: colors.text }]}>{t(seeking ? 'record.seeking' : 'record.nameNote')}</Text>
      </View>
      <SourceRow record={record} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  record: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
