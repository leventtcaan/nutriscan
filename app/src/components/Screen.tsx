import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type ColorValue } from 'react-native';
import { Text } from './Text';
import { t } from '../i18n';
import { fixed, spacing, touchTarget, typography, useInsets, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';

interface RoundButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Dark disc for buttons that float over the photo. */
  overPhoto?: boolean;
  color?: ColorValue;
  disabled?: boolean;
}

export function RoundButton({ icon, label, onPress, overPhoto = false, color, disabled = false }: RoundButtonProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.round, overPhoto && { backgroundColor: fixed.overPhoto }, pressed && styles.dimmed]}
    >
      <Icon name={icon} color={overPhoto ? fixed.white : color ?? colors.text} />
    </Pressable>
  );
}

export function TopBar({ title, progress, left, right }: { title?: string; progress?: number; left?: ReactNode; right?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar}>
      <View style={styles.side}>{left}</View>
      {title
        ? <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.6} style={[typography.heading, styles.barTitle, { color: colors.text }]}>{title}</Text>
        : progress === undefined ? <View style={styles.barTitle} /> : (
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={t('setup.progress')}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
            style={[styles.track, { backgroundColor: colors.soft }]}
          >
            <View style={[styles.done, { width: `${progress * 100}%`, backgroundColor: colors.accent }]} />
          </View>
        )}
      <View style={[styles.side, styles.right]}>{right}</View>
    </View>
  );
}

interface ScreenProps {
  children: ReactNode;
  title?: string;
  /** How far the first setup is, 0 to 1; shown in place of the title. */
  progress?: number;
  onBack?: () => void;
  backDisabled?: boolean;
  left?: ReactNode;
  right?: ReactNode;
  /** Stays in reach of the thumb while the content scrolls. */
  footer?: ReactNode;
  /** The bar with the app's sections; takes the footer's place, from edge to edge. */
  tabs?: ReactNode;
  /** The content handles its own scrolling. */
  scroll?: boolean;
  background?: ColorValue;
  /** Cards reach nearer to the edge than text does, so the content keeps its own margins. */
  wide?: boolean;
  bar?: boolean;
}

/** The plain page: back button, scrolling content, one main action at the bottom. */
export function Screen({ children, title, progress, onBack, backDisabled, left, right, footer, tabs, scroll = true, background, wide = false, bar = true }: ScreenProps) {
  const { colors, isDark } = useTheme();
  const insets = useInsets();
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { backgroundColor: background ?? colors.paper, paddingTop: insets.top }]}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {bar && <TopBar
        title={title}
        progress={progress}
        left={left ?? (onBack && <RoundButton icon="back" label={t('common.back')} onPress={onBack} disabled={backDisabled} />)}
        right={right}
      />}
      {scroll
        ? <ScrollView style={styles.fill} contentContainerStyle={[styles.content, wide && styles.wide]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        : <View style={styles.fill}>{children}</View>}
      {footer && <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>{footer}</View>}
      {tabs}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fill: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.lg },
  wide: { paddingHorizontal: 0, paddingBottom: 44 },
  footer: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: 10, gap: 4 },
  bar: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm },
  side: { minWidth: 44, alignItems: 'flex-start' },
  right: { alignItems: 'flex-end' },
  barTitle: { flex: 1, textAlign: 'center' },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', marginHorizontal: spacing.sm },
  done: { height: 6, borderRadius: 3 },
  round: { ...touchTarget, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.6 },
});
