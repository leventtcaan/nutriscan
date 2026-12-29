import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../../components/Text';
import type { AnalysisResponse } from '../../api/types';
import { Avatar, displayName } from '../../components/Avatar';
import { t } from '../../i18n';
import { showPerson, type Person } from '../../state/people';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { outcomesOf, worstFor } from '../pantry/evaluations';
import { nutrientLabel } from '../review/reviewModel';
import { resultsOf, worstOpen } from './openAnswer';
import { shortReason } from './outcomeExplanation';

/** Everyone at home side by side, each with their result. Choosing someone changes the answer above and needs no new request. */
export function PeopleStrip({ people, personId, answer: { results, mentions } }: { people: readonly Person[]; personId: string | null; answer: Pick<AnalysisResponse, 'results' | 'mentions'> }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const outcomes = outcomesOf(results);
  // Side by side the words would be cut with large text.
  const wide = fontScale > 1.3;

  return (
    <View accessibilityLabel={t('results.people')} style={[styles.list, wide && styles.listWide]}>
      {people.map((person) => {
        const active = person.id === personId;
        const outcome = worstFor(person, outcomes);
        const open = worstOpen(resultsOf(person, results), mentions, (field) => nutrientLabel(field, true));
        const said = outcome && (open?.brief ?? t(`outcome.${outcome}`));
        const deciding = results.filter((result) => person.conditions.includes(result.condition_id) && result.outcome === outcome);
        const why = !active && deciding.length > 0
          ? deciding.length > 1 && outcome === 'UNVERIFIED' ? t('pantry.nothingFound') : shortReason(deciding[0], mentions, (field) => nutrientLabel(field, true))
          : null;
        return (
          <Pressable
            key={person.id}
            testID="person-result"
            accessibilityRole="button"
            accessibilityLabel={outcome ? `${displayName(person)}, ${t(`outcome.${outcome}`)}` : displayName(person)}
            accessibilityHint={(open && !active ? open.headline : why) ?? undefined}
            accessibilityState={{ selected: active }}
            onPress={() => { if (!active) showPerson(person); }}
            style={({ pressed }) => [styles.person, wide && styles.personWide, active && { backgroundColor: colors.soft }, pressed && styles.pressed]}
          >
            <Avatar person={person} size={48} outcome={outcome} absent={open?.kind === 'absent'} />
            <View style={wide ? styles.words : styles.wordsBelow}>
              <Text maxFontSizeMultiplier={1.7} numberOfLines={1} style={[typography.note, active && styles.bold, { color: colors.text }]}>{displayName(person)}</Text>
              {outcome && (
                <Text maxFontSizeMultiplier={1.7} style={[styles.outcome, !wide && styles.centered, { color: outcome === 'NOT_SUITABLE' ? colors.danger : colors.muted }]}>{said}</Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  listWide: { flexDirection: 'column' },
  person: { ...touchTarget, flexGrow: 1, flexBasis: 98, alignItems: 'center', gap: spacing.xs, borderRadius: 18, paddingHorizontal: 4, paddingVertical: spacing.sm },
  personWide: { flexBasis: 'auto', flexDirection: 'row', paddingHorizontal: spacing.sm },
  pressed: { transform: [{ scale: 0.96 }] },
  words: { flex: 1 },
  wordsBelow: { alignItems: 'center', maxWidth: '100%' },
  bold: { fontWeight: '700' },
  outcome: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
  centered: { textAlign: 'center' },
});
