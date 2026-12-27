import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { Text } from '../../components/Text';
import type { ConditionResult } from '../../api/types';
import { Avatar, displayName } from '../../components/Avatar';
import { t } from '../../i18n';
import { showPerson, type Person } from '../../state/people';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { outcomesOf, worstFor } from '../pantry/evaluations';

/** Everyone's result for the same pack. Choosing someone needs no new request. */
export function PeopleStrip({ people, personId, results }: { people: readonly Person[]; personId: string | null; results: readonly ConditionResult[] }) {
  const { colors } = useTheme();
  const outcomes = outcomesOf(results);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('results.people')} style={styles.strip} contentContainerStyle={styles.content}>
      {people.map((person) => {
        const active = person.id === personId;
        const outcome = worstFor(person, outcomes);
        return (
          <Pressable
            key={person.id}
            testID="person-result"
            accessibilityRole="button"
            accessibilityLabel={outcome ? `${displayName(person)}, ${t(`outcome.${outcome}`)}` : displayName(person)}
            accessibilityState={{ selected: active }}
            onPress={() => { if (!active) showPerson(person); }}
            style={styles.person}
          >
            <Avatar person={person} size={36} outcome={outcome} />
            <Text style={[typography.note, styles.name, { color: active ? colors.text : colors.muted }, active && styles.active]}>{displayName(person)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0, marginTop: spacing.sm },
  content: { gap: spacing.md, paddingRight: spacing.md, paddingVertical: 4 },
  person: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontWeight: '700' },
  active: { textDecorationLine: 'underline' },
});
