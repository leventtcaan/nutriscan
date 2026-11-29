import { Pressable, StyleSheet, Text } from 'react-native';
import { spacing, touchTarget, typography, useTheme } from '../theme';

interface ButtonProps {
  label: string;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link';
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  secondary?: boolean;
  expanded?: boolean;
  variant?: 'text' | 'chip';
  fullWidth?: boolean;
}

export function Button({
  label, accessibilityLabel, accessibilityRole = 'button', onPress, disabled = false, selected, secondary = false,
  expanded, variant, fullWidth,
}: ButtonProps) {
  const { colors } = useTheme();
  const outlined = secondary || variant !== undefined || selected === false || disabled;

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, selected, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        fullWidth && styles.fullWidth,
        variant === 'text' && styles.textButton,
        variant === 'chip' && styles.chip,
        {
          borderColor: outlined ? colors.controlBorder : colors.button,
          backgroundColor: outlined
            ? pressed || variant === 'chip' ? colors.note.background : variant === 'text' ? 'transparent' : colors.surface
            : pressed ? colors.buttonPressed : colors.button,
        },
      ]}
    >
      <Text style={[
        styles.label,
        selected && styles.selected,
        { color: disabled ? colors.mutedText : variant === 'text' ? colors.button : outlined ? colors.text : colors.buttonText },
      ]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    ...touchTarget,
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  fullWidth: { alignSelf: 'stretch' },
  textButton: { borderWidth: 0, paddingHorizontal: 0, alignItems: 'flex-start' },
  chip: { borderWidth: 0, borderRadius: 24 },
  label: { ...typography.button, textAlign: 'center' },
  selected: { textDecorationLine: 'underline' },
});
