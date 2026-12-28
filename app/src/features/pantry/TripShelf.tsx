import { useEffect, useMemo } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ApiClient } from '../../api/client';
import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { type Person, useAskedConditions } from '../../state/people';
import { clearTrip, dropYesterday, type TripItem, useTrip } from '../../state/trip';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { BadgeLine, badge, spokenBadge } from './badge';
import { evaluator, useEvaluations } from './evaluations';
import { PackPicture } from './Pack';
import { tripProduct } from './tripProduct';

interface TripShelfProps {
  people: readonly Person[];
  client: ApiClient;
  onOpen: (item: TripItem) => void;
}

/** Everything scanned since the app was opened, so several packs can be compared before anything is kept. */
export function TripShelf({ people, client, onOpen }: TripShelfProps) {
  const items = useTrip();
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items}>
        {items.map((item, index) => {
          const shown = badge(products[index], people, conditions);
          const name = item.pack?.name ?? t('trip.item', { place: items.length - index });
          return (
            <Pressable
              key={item.id}
              testID="trip-item"
              accessibilityRole="button"
              accessibilityLabel={[t('trip.itemLabel', { name }), ...spokenBadge(shown)].join(' ')}
              onPress={() => onOpen(item)}
              style={({ pressed }) => [styles.item, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
            >
              <PackPicture name={item.label ? name : item.draft.ingredientsText.trim().slice(0, 40)} uri={item.label?.photo.uri ?? null} size={160} />
              <Text maxFontSizeMultiplier={1.8} style={[typography.note, styles.name, { color: colors.text }]}>{name}</Text>
              <BadgeLine badge={shown} />
            </Pressable>
          );
        })}
      </ScrollView>
      <Text style={[typography.note, styles.note, { color: colors.muted }]}>{t('trip.note')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, marginTop: spacing.md },
  items: { gap: spacing.sm, paddingHorizontal: spacing.md },
  item: { ...touchTarget, width: 184, borderRadius: 16, padding: spacing.sm, gap: 4 },
  name: { fontWeight: '700', marginTop: 4 },
  dimmed: { opacity: 0.6 },
  note: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
});
