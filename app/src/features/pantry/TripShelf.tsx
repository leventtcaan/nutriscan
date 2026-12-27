import { useEffect, useMemo } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ApiClient } from '../../api/client';
import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { type Person, useAskedConditions } from '../../state/people';
import { clearTrip, dropYesterday, type TripItem, useTrip } from '../../state/trip';
import { fixed, spacing, touchTarget, typography, useTheme } from '../../theme';
import { Badges, badge, spokenBadge } from './badge';
import { evaluator, useEvaluations } from './evaluations';
import { Board, PackPicture } from './Shelf';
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
    <View testID="trip-shelf" style={styles.shelf}>
      <View style={styles.head}>
        <View accessible accessibilityRole="header" accessibilityLabel={t('trip.title')} style={styles.tape}>
          <Text maxFontSizeMultiplier={1.6} style={styles.tapeText}>{t('trip.title')}</Text>
        </View>
        <Button variant="text" label={t('trip.clear')} onPress={confirmClear} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items}>
        {items.map((item, index) => {
          const shown = badge(products[index], people, conditions);
          const name = t('trip.item', { place: items.length - index });
          return (
            <Pressable
              key={item.id}
              testID="trip-item"
              accessibilityRole="button"
              accessibilityLabel={[t('trip.itemLabel', { name }), ...spokenBadge(shown)].join(' ')}
              onPress={() => onOpen(item)}
              style={({ pressed }) => [styles.item, pressed && styles.lifted]}
            >
              <PackPicture name={item.label ? name : item.draft.ingredientsText.trim().slice(0, 40)} uri={item.label?.photo.uri ?? null} height={112} />
              <Badges badge={shown} />
            </Pressable>
          );
        })}
      </ScrollView>
      <Board />
      <Text style={[typography.note, styles.note, { color: colors.muted }]}>{t('trip.note')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shelf: { marginTop: spacing.lg },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingLeft: spacing.lg, paddingRight: spacing.sm },
  tape: { backgroundColor: fixed.white, paddingHorizontal: 16, paddingVertical: 4, borderRadius: 3, transform: [{ rotate: '-1.6deg' }] },
  tapeText: { ...typography.handwriting, fontSize: 21, lineHeight: 29, color: fixed.ink },
  items: { alignItems: 'flex-end', gap: spacing.lg, paddingHorizontal: spacing.lg, paddingTop: 16 },
  item: { ...touchTarget, justifyContent: 'flex-end' },
  lifted: { transform: [{ translateY: -6 }] },
  note: { paddingHorizontal: spacing.lg, paddingTop: 6 },
});
