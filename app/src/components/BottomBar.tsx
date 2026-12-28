import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { t } from '../i18n';
import { touchTarget, useInsets, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';

export type Section = 'pantry' | 'notebook' | 'family' | 'settings';
const before: [Section, IconName][] = [['pantry', 'shelf'], ['notebook', 'notebook']];
const after: [Section, IconName][] = [['family', 'family'], ['settings', 'settings']];

interface BottomBarProps {
  active: Section;
  onSection: (section: Section) => void;
  onScan: () => void;
  disabled?: boolean;
}

/** Two sections on each side and the scan in the middle, where people know it from other food scanners. */
export function BottomBar({ active, onSection, onScan, disabled = false }: BottomBarProps) {
  const { colors } = useTheme();
  const insets = useInsets();

  function renderTab([section, icon]: [Section, IconName]) {
    const selected = section === active;
    const color = selected ? colors.accent : colors.muted;
    return (
      <Pressable
        key={section}
        accessibilityRole="tab"
        accessibilityLabel={t(`section.${section}`)}
        accessibilityState={{ selected, disabled }}
        disabled={disabled}
        onPress={() => { if (!selected) onSection(section); }}
        style={styles.tab}
      >
        <Icon name={icon} size={26} color={color} />
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.text, { color }]}>{t(`section.${section}`)}</Text>
      </Pressable>
    );
  }

  return (
    <View accessibilityRole="tablist" style={[styles.bar, { backgroundColor: colors.paper, borderColor: colors.line, paddingBottom: Math.max(insets.bottom - 8, 6) }]}>
      {before.map(renderTab)}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('pantry.scan')}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onScan}
        style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
      >
        <View style={[styles.scan, { backgroundColor: colors.accent, borderColor: colors.paper }]}><Icon name="scan" size={30} color={colors.onAccent} /></View>
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.text, { color: colors.accent }]}>{t('pantry.scan')}</Text>
      </Pressable>
      {after.map(renderTab)}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, paddingHorizontal: 4 },
  tab: { ...touchTarget, flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  scan: { width: 66, height: 66, borderRadius: 33, borderWidth: 4, marginTop: -34, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  pressed: { transform: [{ scale: 0.96 }] },
});
