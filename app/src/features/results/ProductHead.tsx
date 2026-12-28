import { Linking, Pressable, StyleSheet, View } from 'react-native';
import type { AnalysisResponse, KnownProduct } from '../../api/types';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import type { Draft } from '../../state/session';
import { spacing, typography, useTheme } from '../../theme';
import { PackPicture } from '../pantry/Pack';
import { saysBrand } from '../products/identify';
import { productFacts } from './productFacts';

/** The product as it stands on the shelf: its picture and its name, so one look says that this is the right one. */
export function ProductHead({ name, brand, picture }: { name: string; brand?: string | null; picture: string | null }) {
  const { colors } = useTheme();
  return (
    <View testID="product-head" style={styles.head}>
      <PackPicture name="" uri={picture} size={104} />
      <View style={styles.fill}>
        {!saysBrand(name, brand) && <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[typography.note, { color: colors.muted }]}>{brand}</Text>}
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} numberOfLines={4} style={[typography.section, { color: colors.text }]}>{name}</Text>
      </View>
    </View>
  );
}

/** Says that this is what somebody recorded for the product, not what stands on the pack in the hand. */
export function RecordNotice({ record }: { record: KnownProduct }) {
  const { colors } = useTheme();
  const date = new Date(record.label.seen_on).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  const text = record.from_photo ? t('record.photoNote', { date }) : record.ingredients_text ? t('record.note', { date }) : t('record.nameNote');
  return (
    <View testID="record" style={styles.record}>
      <Text style={[typography.note, { color: colors.muted }]}>{text}</Text>
      <Pressable accessibilityRole="link" hitSlop={10} onPress={() => void Linking.openURL(record.label.url)}>
        <Text style={[typography.note, styles.link, { color: colors.muted }]}>{t(record.photo ? 'record.sourcePhoto' : 'record.source')}</Text>
      </Pressable>
    </View>
  );
}

/** What the label says about the product itself, whoever eats it. Numbers only: none of them is a judgement. */
export function ProductFacts({ draft, analysis }: { draft: Draft; analysis: Pick<AnalysisResponse, 'mentions'> }) {
  const { colors } = useTheme();
  const facts = productFacts(draft, analysis);
  if (facts.length === 0) return null;
  return (
    <View testID="product-facts" style={styles.facts}>
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('facts.title')}</Text>
      <View style={styles.tiles}>
        {facts.map(({ key, value, label, note, share }) => (
          <View key={key} accessible accessibilityLabel={`${label}: ${value}${note ? `, ${note}` : ''}`} style={[styles.tile, { backgroundColor: colors.soft }]}>
            <Text maxFontSizeMultiplier={1.4} style={[styles.value, { color: colors.text }]}>{value}</Text>
            <Text maxFontSizeMultiplier={1.4} style={[typography.body, styles.label, { color: colors.text }]}>{label}</Text>
            {note && <Text maxFontSizeMultiplier={1.4} style={[typography.note, { color: colors.muted }]}>{note}</Text>}
            {share !== null && (
              <View style={[styles.track, { backgroundColor: colors.line }]}>
                <View style={[styles.bar, { width: `${share}%`, backgroundColor: colors.text }]} />
              </View>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  record: { gap: 2, marginTop: spacing.md },
  link: { textDecorationLine: 'underline' },
  facts: { marginTop: spacing.lg, gap: spacing.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '45%', borderRadius: 18, padding: spacing.md, gap: 1 },
  value: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.4 },
  label: { fontWeight: '600' },
  track: { height: 6, borderRadius: 3, marginTop: spacing.xs, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
});
