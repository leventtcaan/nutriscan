import { memo, useEffect } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ApiClient } from '../../api/client';
import { CardRow } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { RoundButton } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { type Person, useAskedConditions } from '../../state/people';
import { useSettings } from '../../state/settings';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { Ring, spokenRing } from '../nutrition/NutritionRing';
import { BadgeLine, BadgeTile, badge, spokenBadge } from '../pantry/badge';
import { evaluator, useEvaluations } from '../pantry/evaluations';
import { daysSince, isOld } from '../pantry/pantryStore';
import { confirmDelete, setFavourite } from './actions';
import { type Entry, periodOf, ringOf } from './history';

interface EntryRowProps {
  entry: Entry;
  first: boolean;
  last: boolean;
  /** Whose results to show: everyone, or one person. */
  people: readonly Person[];
  client: ApiClient;
  onOpen: (entry: Entry) => void;
  /** Without the heart and the bin, where the row is only a way in. */
  plain?: boolean;
  /** Set while two products are being chosen. */
  picked?: boolean;
}

export const EntryRow = memo(function EntryRow({ entry, first, last, people, client, onOpen, plain = false, picked }: EntryRowProps) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { ring: ringOn } = useSettings();
  const conditions = useAskedConditions();
  useEvaluations();
  const { product, item, favourite, at } = entry;
  useEffect(() => {
    // Rows mount as they come near the screen, so only those are asked for.
    evaluator.want([product], conditions, client);
  }, [client, conditions, product]);
  const { name } = product;
  const count = daysSince(at);
  const old = isOld({ checkedAt: at });
  const shelf = t(`pantry.${product.shelf}`);
  const shown = badge(product, people, conditions);
  const values = ringOn ? ringOf(product, conditions) : null;
  const picking = picked !== undefined;
  const about = item ? t(periodOf(at) === 'today' ? 'trip.itemLabel' : 'trip.itemEarlier', { name })
    : old ? t('pantry.itemOld', { name, shelf, count }) : t('pantry.itemLabel', { name, shelf });
  return (
    <CardRow first={first} last={last}>
      <View style={styles.row}>
        <Pressable
          testID={item ? 'trip-item' : 'pantry-item'}
          accessibilityRole={picking ? 'checkbox' : 'button'}
          accessibilityState={picking ? { checked: picked } : undefined}
          accessibilityLabel={[about, ...spokenBadge(shown), values && `${spokenRing(values)}.`].filter(Boolean).join(' ')}
          onPress={() => onOpen(entry)}
          style={({ pressed }) => [styles.item, pressed && styles.dimmed]}
        >
          {picking && (
            <View style={[styles.check, { borderColor: picked ? colors.accent : colors.control, backgroundColor: picked ? colors.accent : 'transparent' }]}>
              {picked && <Icon name="check" size={16} color={colors.onAccent} />}
            </View>
          )}
          <BadgeTile badge={shown} picture={product.picture} />
          <View style={styles.fill}>
            <Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[typography.heading, { color: colors.text }]}>{name}</Text>
            <BadgeLine badge={shown} />
            {old && <Text maxFontSizeMultiplier={1.4} style={[typography.note, { color: colors.muted }]}>{t('pantry.age', { count })}</Text>}
          </View>
          {/* With large text the words need the room; the product's page still has the ring. */}
          {values && fontScale < 1.3 && <Ring values={values} size={42} />}
        </Pressable>
        {!plain && !picking && (
          <View style={styles.tools}>
            <RoundButton
              icon={favourite ? 'heart-full' : 'heart'}
              color={favourite ? colors.accent : colors.muted}
              label={t(favourite ? 'history.unfavourite' : 'history.favourite', { name })}
              onPress={() => setFavourite(entry, !favourite)}
            />
            <RoundButton icon="trash" color={colors.muted} label={t('history.deleteLabel', { name })} onPress={() => confirmDelete(entry)} />
          </View>
        )}
      </View>
    </CardRow>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  item: { ...touchTarget, flex: 1, minHeight: 96, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  fill: { flex: 1, gap: 2 },
  tools: { marginRight: -10, marginLeft: 2 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.6 },
});
