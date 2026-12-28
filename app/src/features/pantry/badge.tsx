import { StyleSheet, View } from 'react-native';
import type { Outcome } from '../../api/types';
import { displayName } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import type { Person } from '../../state/people';
import { typography, useTheme } from '../../theme';
import { OUTCOME_SEVERITY } from '../results/outcomeExplanation';
import { evaluator, worstFor } from './evaluations';
import type { Product } from './pantryStore';

interface Badge {
  outcome: Outcome | null;
  /** Whom the outcome is about. */
  people: Person[];
  /** Several people at home, so the line has to say who. */
  shared: boolean;
  /** The outcome holds for all of them. */
  everyone: boolean;
  status: 'pending' | 'unavailable' | null;
  /** Everyone shown has an answer, and nothing was found for any of them. */
  clear: boolean;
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
  return { outcome, people: about, shared: people.length > 1, everyone: about.length === people.length, status, clear: people.length > 0 && !outcome && !missing };
}

export function spokenBadge({ outcome, people, status, clear }: Badge): string[] {
  const names = people.map(displayName).join(', ');
  return [
    ...(outcome ? [`${outcome === 'NOT_SUITABLE' ? t('pantry.notFor', { names }) : t('pantry.for', { name: names, outcome: t(`outcome.${outcome}`) })}.`] : []),
    ...(clear ? [`${t('outcome.NO_ISSUE_FOUND')}.`] : []),
    ...(status ? [`${t(`pantry.${status}`)}.`] : []),
  ];
}

/** The result as its own line: icon, word and, with several people at home, whom it is about. */
export function BadgeLine({ badge: { outcome, people, shared, everyone, status, clear } }: { badge: Badge }) {
  const { colors } = useTheme();
  const result = outcome ?? (clear ? 'NO_ISSUE_FOUND' : null);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.lines}>
      {result && (
        <View testID={`badge-${result}`} style={styles.line}>
          <OutcomeIcon outcome={result} size={18} />
          <Text maxFontSizeMultiplier={1.6} style={[styles.text, { color: result === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>
            {t(`outcome.${result}`)}
          </Text>
        </View>
      )}
      {outcome && shared && (
        <Text maxFontSizeMultiplier={1.7} style={[typography.note, { color: colors.muted }]}>
          {everyone ? t('pantry.everyone') : people.map(displayName).join(', ')}
        </Text>
      )}
      {status && (
        <View testID={`badge-${status}`} style={styles.line}>
          <Icon name={status === 'pending' ? 'retry' : 'cloud-off'} size={18} color={colors.muted} />
          <Text maxFontSizeMultiplier={1.6} style={[typography.note, styles.shrink, { color: colors.muted }]}>{t(`pantry.${status}`)}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  lines: { gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  text: { ...typography.note, fontWeight: '600', flexShrink: 1 },
});
