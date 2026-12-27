import { StyleSheet, View } from 'react-native';
import type { Outcome } from '../../api/types';
import { Avatar, displayName } from '../../components/Avatar';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { t } from '../../i18n';
import type { Person } from '../../state/people';
import { useTheme } from '../../theme';
import { evaluator, worstFor } from './evaluations';
import type { Product } from './pantryStore';

export interface Badge {
  outcome: Outcome | null;
  notFor: Person[];
}

/** What the corner of a pack says. For everyone: who it does not suit. For one person: their result, unless nothing was found. */
export function badge(product: Product, people: readonly Person[], conditions: readonly string[]): Badge {
  const outcomes = evaluator.outcomes(product, conditions);
  if (people.length === 1) {
    const outcome = worstFor(people[0], outcomes);
    return { outcome: outcome === 'NO_ISSUE_FOUND' ? null : outcome, notFor: [] };
  }
  return { outcome: null, notFor: people.filter((person) => worstFor(person, outcomes) === 'NOT_SUITABLE') };
}

export function spokenBadge({ outcome, notFor }: Badge, name: string): string[] {
  return [
    ...(outcome ? [`${t('pantry.for', { name, outcome: t(`outcome.${outcome}`) })}.`] : []),
    ...(notFor.length > 0 ? [`${t('pantry.notFor', { names: notFor.map(displayName).join(', ') })}.`] : []),
  ];
}

export function Badges({ badge: { outcome, notFor } }: { badge: Badge }) {
  const { colors } = useTheme();
  return (
    <>
      {outcome && <View testID={`badge-${outcome}`} style={[styles.badge, { backgroundColor: colors.paper }]}><OutcomeIcon outcome={outcome} size={28} /></View>}
      {notFor.length > 0 && (
        <View style={styles.badges}>
          {notFor.slice(0, 3).map((person) => <Avatar key={person.id} person={person} size={28} outcome="NOT_SUITABLE" />)}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', right: -8, top: -10, borderRadius: 16, padding: 2 },
  badges: { position: 'absolute', right: -8, top: -10, flexDirection: 'row', gap: 4 },
});
