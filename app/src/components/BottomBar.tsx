import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { t } from '../i18n';
import { spacing, touchTarget, useTheme } from '../theme';
import { Icon } from './Icon';

export type Section = 'pantry' | 'notebook' | 'family';
const sections = [['pantry', 'shelf'], ['notebook', 'notebook'], ['family', 'family']] as const;

export function BottomBar({ active, onSection, onScan }: { active: Section; onSection: (section: Section) => void; onScan: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar}>
      <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: colors.paper }]}>
        {sections.map(([section, icon]) => {
          const selected = section === active;
          const color = selected ? colors.text : colors.muted;
          return (
            <Pressable
              key={section}
              accessibilityRole="tab"
              accessibilityLabel={t(`section.${section}`)}
              accessibilityState={{ selected }}
              onPress={() => { if (!selected) onSection(section); }}
              style={[styles.tab, selected && { backgroundColor: colors.soft }]}
            >
              <Icon name={icon} size={25} color={color} />
              <Text maxFontSizeMultiplier={1.3} style={[styles.text, { color }]}>{t(`section.${section}`)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('pantry.scan')}
        onPress={onScan}
        style={({ pressed }) => [styles.scan, { backgroundColor: colors.accent }, pressed && styles.pressed]}
      >
        <Icon name="scan" size={30} color={colors.onAccent} />
        <Text maxFontSizeMultiplier={1.3} style={[styles.text, { color: colors.onAccent }]}>{t('pantry.scan')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 10 },
  tabs: { flex: 1, flexDirection: 'row', borderRadius: 33, padding: 5 },
  tab: { ...touchTarget, minHeight: 56, flex: 1, borderRadius: 28, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  scan: { ...touchTarget, minWidth: 78, borderRadius: 33, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  text: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  pressed: { transform: [{ scale: 0.97 }] },
});
