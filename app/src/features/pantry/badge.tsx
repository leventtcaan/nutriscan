import { StyleSheet, View } from 'react-native';
import type { Outcome } from '../../api/types';
import { Avatar, displayName } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { t } from '../../i18n';
import type { Person } from '../../state/people';
import { useTheme } from '../../theme';
import { OUTCOME_SEVERITY } from '../results/outcomeExplanation';
import { evaluator, worstFor } from './evaluations';
import type { Product } from './pantryStore';

interface Badge {
  outcome: Outcome | null;
  /** Whom the outcome is about. */
  people: Person[];
  /** Several people at home, so the corner has to show who. */
  shared: boolean;
  status: 'pending' | 'unavailable' | null;
}

/** The strongest known result and, separately, whether anyone is still missing an answer. */
export function badge(product: Product, people: readonly Person[], conditions: readonly string[]): Badge {
  const outcomes = evaluator.outcomes(product, conditions);
  let outcome: Outcome | null = null;
  let about: Person[] = [];
  let missing = false;
  for (const person of people) {
    const answered = person.conditions.filter((id) => outcomes?.[id] !== undefined);
    missing ||= answered.length < person.conditions.length;
    const result = worstFor({ conditions: answered }, outcomes);
    if (!result || result === 'NO_ISSUE_FOUND') continue;
    if (!outcome || OUTCOME_SEVERITY[result] < OUTCOME_SEVERITY[outcome]) {
      outcome = result;
      about = [person];
    } else if (result === outcome) {
      about.push(person);
    }
  }
  const status = missing ? (evaluator.isPending(product.id) ? 'pending' : 'unavailable') : null;
  return { outcome, people: about, shared: people.length > 1, status };
}

export function spokenBadge({ outcome, people, status }: Badge): string[] {
  const names = people.map(displayName).join(', ');
  return [
    ...(outcome ? [`${outcome === 'NOT_SUITABLE' ? t('pantry.notFor', { names }) : t('pantry.for', { name: names, outcome: t(`outcome.${outcome}`) })}.`] : []),
    ...(status ? [`${t(`pantry.${status}`)}.`] : []),
  ];
}

export function Badges({ badge: { outcome, people, shared, status } }: { badge: Badge }) {
  const { colors } = useTheme();
  if (!outcome && !status) return null;
  return (
    <View style={styles.corner} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {outcome && shared && (
        <View testID={`badge-${outcome}`} style={styles.people}>
          {people.slice(0, 3).map((person) => <Avatar key={person.id} person={person} size={28} outcome={outcome} />)}
        </View>
      )}
      {outcome && !shared && <View testID={`badge-${outcome}`} style={[styles.badge, { backgroundColor: colors.paper }]}><OutcomeIcon outcome={outcome} size={28} /></View>}
      {status && (
        <View testID={`badge-${status}`} style={[styles.badge, { backgroundColor: colors.paper }]}>
          <Icon name={status === 'pending' ? 'retry' : 'cloud-off'} size={20} color={colors.muted} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', right: -8, top: -10, alignItems: 'flex-end', gap: 4 },
  people: { flexDirection: 'row', gap: 4 },
  badge: { borderRadius: 16, padding: 2 },
});
