import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import type { ConditionResult } from '../../api/types';
import { Avatar, displayName } from '../../components/Avatar';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { t } from '../../i18n';
import { showPerson, type Person } from '../../state/people';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { outcomesOf, worstFor } from '../pantry/evaluations';

/** Everyone's result for the same pack, one row each. Choosing someone needs no new request. */
export function PeopleStrip({ people, personId, results }: { people: readonly Person[]; personId: string | null; results: readonly ConditionResult[] }) {
  const { colors } = useTheme();
  const outcomes = outcomesOf(results);

  return (
    <View accessibilityLabel={t('results.people')} style={[styles.list, { borderColor: colors.line }]}>
      {people.map((person, index) => {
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
            style={[styles.person, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }, active && { backgroundColor: colors.soft }]}
          >
            <Avatar person={person} size={34} />
            <Text maxFontSizeMultiplier={1.7} style={[typography.body, styles.name, { color: colors.text }]}>{displayName(person)}</Text>
            {outcome && (
              <View style={styles.outcome}>
                <OutcomeIcon outcome={outcome} size={20} />
                <Text maxFontSizeMultiplier={1.7} style={[typography.note, styles.word, { color: outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>{t(`outcome.${outcome}`)}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  person: { ...touchTarget, minHeight: 56, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  name: { fontWeight: '600', flexGrow: 1 },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  word: { fontWeight: '700' },
});
