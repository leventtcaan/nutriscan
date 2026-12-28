import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { useTheme } from '../../theme';
import type { RingValue } from './ring';

const ORDER = { low: 0, medium: 1, high: 1 } as const;

export function spokenRing(values: readonly RingValue[]): string {
  const low = values.filter(({ level }) => level === 'low').length;
  return values.every(({ level }) => level) ? t('ring.spoken', { low, count: values.length }) : t('ring.spokenOpen');
}

/**
 * A quarter for each value: filled when it is low, grey when it is not, only a trace when the label gave none. The four sides of a
 * round border are the quarters, so no drawing library is needed.
 */
export const Ring = memo(function Ring({ values, size = 46, background }: { values: readonly RingValue[]; size?: number; background?: string }) {
  const { colors } = useTheme();
  if (values.every(({ level }) => level === null)) return null;
  const complete = values.every(({ level }) => level);
  const [top, right, bottom, left] = [...values].sort((a, b) => (a.level ? ORDER[a.level] : 2) - (b.level ? ORDER[b.level] : 2))
    .map(({ level }) => (level === 'low' ? colors.accent : level ? colors.ringRest : colors.line));
  const behind = background ?? colors.paper;
  const width = Math.round(size * 0.13);
  const gap = Math.max(2, Math.round(size * 0.05));
  return (
    <View testID="ring" accessible accessibilityRole="image" accessibilityLabel={spokenRing(values)} style={{ width: size, height: size }}>
      <View style={[styles.layer, styles.turned, { borderRadius: size / 2, borderWidth: width, borderTopColor: top, borderRightColor: right, borderBottomColor: bottom, borderLeftColor: left }]} />
      <View style={[styles.layer, styles.center]}><View style={{ width: gap, height: size, backgroundColor: behind }} /></View>
      <View style={[styles.layer, styles.center]}><View style={{ width: size, height: gap, backgroundColor: behind }} /></View>
      <View style={[styles.layer, styles.center]}>
        <Text allowFontScaling={false} style={{ fontSize: size * 0.29, fontWeight: '800', color: colors.text, backgroundColor: behind }}>
          {complete ? `${values.filter(({ level }) => level === 'low').length}/${values.length}` : '?'}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject },
  turned: { transform: [{ rotate: '45deg' }] },
  center: { alignItems: 'center', justifyContent: 'center' },
});
