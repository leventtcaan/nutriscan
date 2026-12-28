import { useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, View } from 'react-native';
import type { ApiClient } from '../../api/client';
import { Button } from '../../components/Button';
import { CardRow } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { type Person, showPerson, useAskedConditions } from '../../state/people';
import { getSession } from '../../state/session';
import { clearTrip, dropYesterday, type TripItem, useTrip } from '../../state/trip';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { BadgeLine, BadgeTile, badge, spokenBadge } from './badge';
import { evaluator, useEvaluations, warnedMost } from './evaluations';
import { tripProduct } from './tripProduct';

/** The rest stays one tap away, so the kept products below are still in sight. */
const FEW = 4;

interface TripShelfProps {
  people: readonly Person[];
  client: ApiClient;
  onOpen: (item: TripItem) => void;
}

/** Everything scanned since the app was opened, so several packs can be compared before anything is kept. */
export function TripShelf({ people, client, onOpen }: TripShelfProps) {
  const items = useTrip();
  const [all, setAll] = useState(false);
  const { colors } = useTheme();
  const conditions = useAskedConditions();
  useEvaluations();
  const products = useMemo(() => items.map(tripProduct), [items]);
  useEffect(() => {
    evaluator.want(products, conditions, client);
  }, [client, conditions, products]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function check() {
      clearTimeout(timer);
      dropYesterday();
      timer = setTimeout(check, new Date().setHours(24, 0, 0, 0) - Date.now());
    }
    check();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);
  if (items.length === 0) return null;

  /** The row says "Uygun değil · Annem", so the page opens on Annem. */
  function open(item: TripItem, index: number) {
    const outcomes = evaluator.outcomes(products[index], conditions);
    const [only, second] = people;
    const person = second ? outcomes && warnedMost(people, outcomes, getSession().personId) : only;
    if (person) showPerson(person);
    onOpen(item);
  }

  function confirmClear() {
    Alert.alert(t('trip.clearTitle'), t('trip.clearBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('trip.clearConfirm'), style: 'destructive', onPress: clearTrip },
    ]);
  }

  return (
    <View testID="trip-shelf">
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[typography.section, { color: colors.text }]}>{t('trip.title')}</Text>
        <Button variant="text" label={t('trip.clear')} onPress={confirmClear} />
      </View>
      {items.slice(0, all ? undefined : FEW).map((item, index, shownItems) => {
        const shown = badge(products[index], people, conditions);
        const { name } = products[index];
        return (
          <CardRow key={item.id} first={index === 0} last={index === shownItems.length - 1}>
            <Pressable
              testID="trip-item"
              accessibilityRole="button"
              accessibilityLabel={[t('trip.itemLabel', { name }), ...spokenBadge(shown)].join(' ')}
              onPress={() => open(item, index)}
              style={({ pressed }) => [styles.item, pressed && styles.dimmed]}
            >
              <BadgeTile badge={shown} picture={products[index].picture} />
              <View style={styles.fill}>
                <Text maxFontSizeMultiplier={1.6} numberOfLines={2} style={[typography.heading, { color: colors.text }]}>{name}</Text>
                <BadgeLine badge={shown} />
              </View>
              <Icon name="forward" size={18} color={colors.muted} />
            </Pressable>
          </CardRow>
        );
      })}
      {items.length > FEW && !all && <Button variant="text" label={t('trip.all', { count: items.length })} onPress={() => setAll(true)} />}
      <Text style={[typography.note, styles.note, { color: colors.muted }]}>{t('trip.note')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, marginTop: spacing.md },
  item: { ...touchTarget, minHeight: 96, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.sm },
  fill: { flex: 1, gap: 2 },
  dimmed: { opacity: 0.6 },
  note: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
});
