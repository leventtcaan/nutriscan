import { StyleSheet, Text, View } from 'react-native';
import type { Outcome } from '../api/types';
import { t } from '../i18n';
import { spacing, typography, useTheme } from '../theme';

const marks: Record<Outcome, string> = {
  NOT_SUITABLE: '×',
  CAUTION: '!',
  UNVERIFIED: '?',
  NO_ISSUE_FOUND: '−',
};

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  const { colors } = useTheme();
  const { background, text } = colors.outcome[outcome];
  const filled = outcome === 'NOT_SUITABLE';
  const triangle = outcome === 'CAUTION';

  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.icon}
      >
        <View style={triangle
          ? [styles.triangle, { borderBottomColor: text }]
          : [styles.circle, { borderColor: text, backgroundColor: filled ? text : background }]}
        />
        <Text
          allowFontScaling={false}
          style={[styles.mark, triangle && styles.triangleMark, { color: filled || triangle ? background : text }]}
        >
          {marks[outcome]}
        </Text>
      </View>
      <Text style={[styles.label, { color: text }]}>{t(`outcome.${outcome}`)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  label: { ...typography.note, flexShrink: 1 },
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5 },
  triangle: {
    width: 0,
    height: 0,
    borderLeftWidth: 10,
    borderRightWidth: 10,
    borderBottomWidth: 18,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  mark: {
    position: 'absolute',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    includeFontPadding: false,
  },
  triangleMark: { marginTop: 4 },
});
