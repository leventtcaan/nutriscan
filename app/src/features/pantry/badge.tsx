import { StyleSheet, View } from 'react-native';
import type { Outcome } from '../../api/types';
import { displayName } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import type { Person } from '../../state/people';
import { typography, useTheme } from '../../theme';
import { type OpenAnswer, openOrder } from '../results/openAnswer';
import { OUTCOME_SEVERITY } from '../results/outcomeExplanation';
import { evaluator, worstFor } from './evaluations';
import { PackPicture } from './Pack';
import type { Product } from './pantryStore';
import { capitalize } from '../review/reviewModel';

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
  /** What an open outcome can still tell, said in place of it. */
  open: OpenAnswer | null;
  /** What the outcome rests on, in a few words: the words of the label, or what is missing. */
  why: string | null;
  /** `why` is only the standing remark under "listede yok". A row has no room for it and would cut it in the middle. */
  remark: boolean;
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
  const reasons = outcome ? evaluator.reasons(product, conditions, [...new Set(about.flatMap(({ conditions: ids }) => ids))], outcome) : [];
  // Without a finding there are no words to name, and one reason for each condition would be a list of the same thing.
  const words = [...new Set(reasons.flatMap(({ reason }) => (outcome === 'UNVERIFIED' ? reason : reason.split(', '))))];
  // Open for everyone, but not for the same reason: each reason stands with the people it is about.
  const groups = new Map<string, { open: OpenAnswer; people: Person[] }>();
  if (outcome === 'UNVERIFIED') {
    for (const person of about) {
      const answer = evaluator.open(product, conditions, person.conditions);
      const same = answer && groups.get(answer.brief);
      // "Süt listede yok" and "Gluten listede yok" share the short line, not what is said under it.
      if (answer) groups.set(answer.brief, { open: same && same.open.headline !== answer.headline ? { ...answer, headline: answer.brief, line: answer.kind === 'absent' ? t('open.absentLine') : null } : answer, people: [...same?.people ?? [], person] });
    }
  }
  const [first, ...rest] = [...groups.values()].sort((a, b) => openOrder(a.open) - openOrder(b.open));
  // Somebody without a reason of their own: then the outcome itself is said for all.
  const open = first && [first, ...rest].flatMap((group) => group.people).length === about.length ? first.open : null;
  if (open) about = first.people;
  const others = rest.map((group) => t('open.about', { what: group.open.brief, names: group.people.map(displayName).join(', ') })).join(t('results.separator'));
  const why = open ? others || open.line || (open.brief === open.headline ? null : open.headline) : (outcome === 'UNVERIFIED' && words.length > 1 ? t('pantry.nothingFound') : words.slice(0, 2).join(', ')) || null;
  return { why, remark: open?.kind === 'absent' && !others, open, outcome, people: about, shared: people.length > 1, everyone: about.length === people.length, status, clear: people.length > 0 && !outcome && !missing };
}

export function spokenBadge({ outcome, people, status, clear, why, open }: Badge): string[] {
  const names = people.map(displayName).join(', ');
  return [
    ...(outcome ? [`${outcome === 'NOT_SUITABLE' ? t('pantry.notFor', { names }) : t('pantry.for', { name: names, outcome: t(`outcome.${outcome}`) })}.`] : []),
    ...(open ? [`${open.brief}.`] : []),
    ...(why ? [`${why.replace(/\.$/u, '')}.`] : []),
    ...(clear ? [`${t('outcome.NO_ISSUE_FOUND')}.`] : []),
    ...(status ? [`${t(`pantry.${status}`)}.`] : []),
  ];
}

/** The product at the start of a row, with the result on its corner. Without a picture of the front the result fills the
 * place: a cropped piece of a label would say nothing there. */
export function BadgeTile({ badge: { outcome, clear, status, open }, picture }: { badge: Badge; picture?: string }) {
  const { colors } = useTheme();
  const result = outcome ?? (clear ? 'NO_ISSUE_FOUND' : null);
  if (picture) {
    return (
      <View testID={result ? `badge-${result}` : undefined} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <PackPicture name="" uri={picture} size={TILE} />
        {result && <View style={[styles.corner, { backgroundColor: colors.paper }]}><OutcomeIcon outcome={result} size={26} absent={open?.kind === 'absent'} /></View>}
      </View>
    );
  }
  return (
    <View
      testID={result ? `badge-${result}` : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.tile, { backgroundColor: result ? colors.outcome[result].background : colors.soft }]}
    >
      {result ? <OutcomeIcon outcome={result} size={36} onBanner absent={open?.kind === 'absent'} /> : <Icon name={status === 'pending' ? 'retry' : 'cloud-off'} size={24} color={colors.muted} />}
    </View>
  );
}

/** The outcome, whom it is about when several people live here, and below it why. */
export function BadgeLine({ badge: { outcome, people, shared, everyone, status, clear, why, remark, open } }: { badge: Badge }) {
  const { colors } = useTheme();
  const result = outcome ?? (clear ? 'NO_ISSUE_FOUND' : null);
  const who = outcome && shared ? (everyone ? t('pantry.everyone') : people.map(displayName).join(', ')) : null;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.lines}>
      {result && (
        <Text maxFontSizeMultiplier={1.6} numberOfLines={2} style={[styles.text, { color: result === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>
          {[(open?.kind === 'absent' ? open.headline : open?.brief) ?? t(`outcome.${result}`), who].filter(Boolean).join(t('results.separator'))}
        </Text>
      )}
      {(why || open) && <Text maxFontSizeMultiplier={1.6} numberOfLines={2} style={[typography.note, { color: colors.muted }]}>{[open && t('outcome.UNVERIFIED'), why && !remark && capitalize(why)].filter(Boolean).join(t('results.separator'))}</Text>}
      {status && (
        <Text testID={`badge-${status}`} maxFontSizeMultiplier={1.6} style={[typography.note, { color: colors.muted }]}>{t(`pantry.${status}`)}</Text>
      )}
    </View>
  );
}

const TILE = 72;

const styles = StyleSheet.create({
  tile: { width: TILE, height: TILE, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', right: -7, bottom: -7, borderRadius: 16, padding: 2 },
  lines: { gap: 2 },
  text: { ...typography.note, fontWeight: '700' },
});
