import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Avatar, displayName } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { type Person, readyPeople, useAskedConditions } from '../../state/people';
import { useSession } from '../../state/session';
import { useSettings } from '../../state/settings';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { type Entry, outcomeOf, ringOf } from '../history/history';
import { useCatalogNames, useEntries } from '../history/useEntries';
import { Ring } from '../nutrition/NutritionRing';
import { ringValues } from '../nutrition/ring';
import { badge } from '../pantry/badge';
import { evaluator, useEvaluations } from '../pantry/evaluations';
import { PackPicture } from '../pantry/Pack';
import { getPantry } from '../pantry/pantry';
import { ShelfNotice } from '../pantry/ShelfNotice';
import { capitalize, nutrientLabel } from '../review/reviewModel';
import { compareRows, measuredAlike } from './compare';

interface CompareScreenProps {
  first: string;
  second: string;
  client?: ApiClient;
  onOpen: (entry: Entry) => void;
  onBack: () => void;
}

/** Two products side by side: first whom they suit, then the numbers. */
export function CompareScreen({ first, second, client = api, onOpen, onBack }: CompareScreenProps) {
  const { colors } = useTheme();
  const { entries, status } = useEntries();
  const { ring: ringOn } = useSettings();
  const session = useSession();
  const people = readyPeople(session);
  const conditions = useAskedConditions();
  useEvaluations();
  useCatalogNames(client);
  const pair = useMemo(() => [first, second].flatMap((id) => entries.find((entry) => entry.id === id) ?? []), [entries, first, second]);
  useEffect(() => {
    evaluator.want(pair.map(({ product }) => product), conditions, client);
  }, [client, conditions, pair]);

  if (pair.length < 2) {
    return (
      <Screen title={t('compare.title')} onBack={onBack} background={colors.canvas}>
        <Text style={[typography.body, styles.center, { color: colors.text }]}>{t(status === 'loading' ? 'startup.loading' : 'product.missing')}</Text>
        <Button variant="text" label={t('common.back')} onPress={onBack} />
      </Screen>
    );
  }

  const [a, b] = pair;
  const alike = measuredAlike(a.product, b.product);
  const rows = compareRows(ringValues(a.product), ringValues(b.product), alike);
  const outcomes = pair.map((entry) => outcomeOf(entry, people, conditions));
  const refused = pair.filter((_, index) => outcomes[index] === 'NOT_SUITABLE');
  const lower = (side: 'first' | 'second') => rows.filter(({ less }) => less === side).length;
  const known = rows.filter((row) => row.first !== null && row.second !== null).length;
  const [title, body] = refused.length === 2 ? [t('compare.neither'), t('compare.refusedBody')]
    : refused.length === 1 ? [t('compare.refused', { name: refused[0].product.name }), t('compare.refusedBody')]
      // Until both are answered, fewer grams must not read as the better choice.
      : outcomes.some((outcome) => !outcome) ? [t('compare.waiting'), t('compare.waitingBody')]
      : !alike ? [t('compare.unlike'), t('compare.unlikeBody')]
        : known === 0 ? [t('compare.unknown'), t('compare.unknownBody')]
          : lower('first') === lower('second') ? [t('compare.even'), t('compare.numbersBody')]
            : [t('compare.lower', { name: (lower('first') > lower('second') ? a : b).product.name, count: Math.max(lower('first'), lower('second')) }), t('compare.numbersBody')];
  const muted = [typography.note, { color: colors.muted }];
  const head = [typography.section, styles.head, { color: colors.text }];

  function answer(entry: Entry, person: Person) {
    const outcome = outcomeOf(entry, [person], conditions);
    const open = badge(entry.product, [person], conditions).open;
    return { outcome, label: outcome ? [t(`outcome.${outcome}`), open?.brief].filter(Boolean).join(t('results.separator')) : t(evaluator.isPending(entry.id) ? 'pantry.pending' : 'pantry.unavailable') };
  }

  return (
    <Screen title={t('compare.title')} onBack={onBack} background={colors.canvas} wide>
      <View style={styles.pair}>
        {pair.map((entry, index) => {
          const { product } = entry;
          const outcome = outcomes[index];
          const values = ringOn ? ringOf(product, conditions) : null;
          const { why, open } = badge(product, people, conditions);
          return (
            <Pressable
              key={entry.id}
              testID="compare-product"
              accessibilityRole="button"
              accessibilityLabel={[product.name, outcome && t(`outcome.${outcome}`), open?.headline, why].filter(Boolean).join('. ')}
              onPress={() => onOpen(entry)}
              style={({ pressed }) => [styles.product, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
            >
              <PackPicture name={product.name} uri={product.picture ?? getPantry().photoUri(product)} size={88} />
              <Text maxFontSizeMultiplier={1.3} numberOfLines={3} style={[typography.body, styles.bold, styles.center, { color: colors.text }]}>{product.name}</Text>
              {outcome && (
                <View style={styles.outcome}>
                  <OutcomeIcon outcome={outcome} size={20} absent={open?.kind === 'absent'} />
                  <Text maxFontSizeMultiplier={1.1} style={[typography.note, styles.bold, styles.shrink, { color: outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>{[t(`outcome.${outcome}`), open?.brief].filter(Boolean).join(t('results.separator'))}</Text>
                </View>
              )}
              {values && <Ring values={values} size={54} />}
            </Pressable>
          );
        })}
      </View>
      <View testID="compare-summary" style={[styles.summary, { backgroundColor: colors.paper }]}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.section, { color: colors.text }]}>{title}</Text>
        <Text style={[typography.body, { color: colors.muted }]}>{body}</Text>
      </View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={head}>{t('compare.whom')}</Text>
      <View style={[styles.group, { backgroundColor: colors.paper }]}>
        {people.map((person, index) => {
          const [left, right] = pair.map((entry) => answer(entry, person));
          return (
            <View
              key={person.id}
              accessible
              accessibilityLabel={`${displayName(person)}. ${a.product.name}: ${left.label}. ${b.product.name}: ${right.label}.`}
              style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }]}
            >
              <Side {...left} />
              <View style={styles.middle}>
                <Avatar person={person} size={30} />
                <Text maxFontSizeMultiplier={1.2} style={[muted, styles.center]}>{displayName(person)}</Text>
              </View>
              <Side {...right} />
            </View>
          );
        })}
      </View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={head}>{t('ring.values')}</Text>
      <View style={[styles.group, { backgroundColor: colors.paper }]}>
        {rows.map(({ field, first: left, second: right, less }, index) => {
          const name = capitalize(nutrientLabel(field, true));
          const text = (amount: string | null) => (amount === null ? t('ring.unread') : `${amount} g`);
          const cell = (amount: string | null, lowest: boolean) => (
            <Text maxFontSizeMultiplier={1.2} style={[typography.body, styles.side, lowest && styles.bold, { color: lowest ? colors.accent : amount === null ? colors.muted : colors.text }]}>{text(amount)}</Text>
          );
          return (
            <View
              key={field}
              accessible
              accessibilityLabel={`${name}. ${a.product.name}: ${text(left)}. ${b.product.name}: ${text(right)}.`}
              style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }]}
            >
              {cell(left, less === 'first')}
              <Text maxFontSizeMultiplier={1.2} style={[muted, styles.middle, styles.center]}>{name}</Text>
              {cell(right, less === 'second')}
            </View>
          );
        })}
      </View>
      <Text style={[muted, styles.note]}>{alike ? t(a.product.basis === 'per_100ml' ? 'facts.per100ml' : 'facts.per100g') : t('compare.unlikeBody')}</Text>
      <ShelfNotice client={client} />
    </Screen>
  );
}

function Side({ outcome, label }: { outcome: Parameters<typeof OutcomeIcon>[0]['outcome'] | null; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.answer}>
      {outcome && <OutcomeIcon outcome={outcome} size={22} />}
      <Text maxFontSizeMultiplier={1} style={[typography.note, styles.bold, styles.center, { color: outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: '700' },
  center: { textAlign: 'center' },
  shrink: { flexShrink: 1 },
  dimmed: { opacity: 0.6 },
  pair: { flexDirection: 'row', gap: spacing.sm, marginHorizontal: spacing.md },
  product: { ...touchTarget, flex: 1, alignItems: 'center', gap: spacing.xs, borderRadius: 20, padding: spacing.sm },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  summary: { marginHorizontal: spacing.md, marginTop: spacing.sm, borderRadius: 20, padding: spacing.md, gap: 4 },
  head: { paddingHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: 10 },
  group: { marginHorizontal: spacing.md, borderRadius: 16, paddingHorizontal: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: spacing.xs },
  side: { flex: 1, textAlign: 'center' },
  answer: { flex: 1, alignItems: 'center', gap: 2 },
  middle: { width: 92, alignItems: 'center', gap: 2 },
  note: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
});
