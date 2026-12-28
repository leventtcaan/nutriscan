import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import type { AnalysisResponse } from '../../api/types';
import { Avatar, displayName } from '../../components/Avatar';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { t } from '../../i18n';
import { showPerson, type Person } from '../../state/people';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { outcomesOf, worstFor } from '../pantry/evaluations';
import { capitalize, nutrientLabel } from '../review/reviewModel';
import { shortReason } from './outcomeExplanation';

/** Everyone's result for the same pack, one row each. Choosing someone needs no new request. */
export function PeopleStrip({ people, personId, answer: { results, mentions } }: { people: readonly Person[]; personId: string | null; answer: Pick<AnalysisResponse, 'results' | 'mentions'> }) {
  const { colors } = useTheme();
  const outcomes = outcomesOf(results);

  return (
    <View accessibilityLabel={t('results.people')} style={[styles.list, { borderColor: colors.line }]}>
      {people.map((person, index) => {
        const active = person.id === personId;
        const outcome = worstFor(person, outcomes);
        const deciding = results.filter((result) => person.conditions.includes(result.condition_id) && result.outcome === outcome);
        // One reason a row; the open person's own is in the banner above.
        const why = !active && deciding.length > 0
          ? deciding.length > 1 && outcome === 'UNVERIFIED' ? t('pantry.nothingFound') : shortReason(deciding[0], mentions, (field) => nutrientLabel(field, true))
          : null;
        return (
          <Pressable
            key={person.id}
            testID="person-result"
            accessibilityRole="button"
            accessibilityLabel={outcome ? `${displayName(person)}, ${t(`outcome.${outcome}`)}` : displayName(person)}
            accessibilityHint={why ?? undefined}
            accessibilityState={{ selected: active }}
            onPress={() => { if (!active) showPerson(person); }}
            style={[styles.person, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }, active && { backgroundColor: colors.soft }]}
          >
            <Avatar person={person} size={34} />
            <View style={styles.who}>
              <Text maxFontSizeMultiplier={1.7} style={[typography.body, styles.name, { color: colors.text }]}>{displayName(person)}</Text>
              {why && <Text maxFontSizeMultiplier={1.7} numberOfLines={2} style={[typography.note, { color: colors.muted }]}>{capitalize(why)}</Text>}
            </View>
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
  who: { flexGrow: 1, flexShrink: 1, flexBasis: 120 },
  name: { fontWeight: '600' },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  word: { fontWeight: '700' },
});
