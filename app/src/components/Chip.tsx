import { Pressable, StyleSheet } from 'react-native';
import type { Outcome } from '../api/types';
import { type Person } from '../state/people';
import { spacing, touchTarget, typography, useTheme } from '../theme';
import { Avatar } from './Avatar';
import { OutcomeIcon } from './OutcomeIcon';
import { Text } from './Text';

/** One choice in a row of choices. */
export function Chip({ label, person, outcome, active, onPress }: { label: string; person?: Person; outcome?: Outcome; active: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, person && styles.personChip, { backgroundColor: active ? colors.text : colors.paper }]}
    >
      {person && <Avatar person={person} size={28} />}
      {outcome && !active && <OutcomeIcon outcome={outcome} size={18} />}
      <Text style={[typography.body, styles.text, { color: active ? colors.paper : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: 22, paddingHorizontal: 16 },
  personChip: { paddingLeft: 8 },
  text: { fontWeight: '600' },
});
