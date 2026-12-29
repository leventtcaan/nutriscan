import { Pressable, StyleSheet } from 'react-native';
import { Text } from './Text';
import { fixed, spacing, touchTarget, typography, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';

interface ButtonProps {
  label: string;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link';
  onPress: () => void;
  disabled?: boolean;
  expanded?: boolean;
  /** `primary`: the one main action. `text`: a way out or a detail. `pill`: a small action inside content. */
  variant?: 'primary' | 'text' | 'pill' | 'soft';
  /** On the brand colour: white with brand letters. */
  onBrand?: boolean;
  align?: 'center' | 'start';
  icon?: IconName;
}

export function Button({
  label, accessibilityLabel, accessibilityRole = 'button', onPress, disabled = false, expanded, variant = 'primary',
  align = 'center', icon, onBrand = false,
}: ButtonProps) {
  const { colors } = useTheme();
  const filled = variant === 'primary' || variant === 'pill';
  const textColor = onBrand ? (filled ? fixed.brand : fixed.white) : disabled ? colors.muted : filled ? colors.onAccent : colors.accent;

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        align === 'start' && styles.start,
        variant !== 'text' && { backgroundColor: onBrand ? fixed.white : disabled || !filled ? colors.soft : colors.accent },
        pressed && (filled ? styles.pressed : styles.dimmed),
      ]}
    >
      {icon && <Icon name={icon} color={textColor} />}
      <Text style={[typography.button, styles.label, variant !== 'primary' && styles.smaller, align === 'start' && styles.labelStart, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { ...touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, maxWidth: '100%' },
  primary: { minHeight: 56, borderRadius: 16, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  text: { minHeight: 48, paddingVertical: spacing.xs },
  pill: { borderRadius: 22, paddingHorizontal: spacing.md, paddingVertical: 10 },
  soft: { borderRadius: 14, paddingHorizontal: spacing.md, paddingVertical: 10 },
  start: { alignSelf: 'flex-start', justifyContent: 'flex-start' },
  pressed: { transform: [{ scale: 0.97 }] },
  dimmed: { opacity: 0.6 },
  label: { textAlign: 'center', flexShrink: 1 },
  labelStart: { textAlign: 'left' },
  smaller: { fontSize: 17 },
});
