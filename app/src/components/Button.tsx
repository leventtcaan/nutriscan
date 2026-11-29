import { Pressable, StyleSheet, Text } from 'react-native';
import { spacing, typography, useTheme } from '../theme';

interface ButtonProps {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  secondary?: boolean;
}

export function Button({ label, accessibilityLabel, onPress, disabled = false, selected, secondary = false }: ButtonProps) {
  const { colors } = useTheme();
  const outlined = secondary || selected === false || disabled;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          borderColor: outlined ? colors.controlBorder : colors.button,
          backgroundColor: outlined
            ? pressed ? colors.note.background : colors.surface
            : pressed ? colors.buttonPressed : colors.button,
        },
      ]}
    >
      <Text style={[
        styles.label,
        selected && styles.selected,
        { color: disabled ? colors.mutedText : outlined ? colors.text : colors.buttonText },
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
    minHeight: 48,
    minWidth: 48,
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  label: { ...typography.button, textAlign: 'center' },
  selected: { textDecorationLine: 'underline' },
});
