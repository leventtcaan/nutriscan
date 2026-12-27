import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, SectionList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Avatar, displayName } from '../../components/Avatar';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Button } from '../../components/Button';
import { RoundButton, Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { type Person, readyPeople, showPerson, useAskedConditions } from '../../state/people';
import { type TripItem, useTrip } from '../../state/trip';
import { getSession, updateSession, useSession } from '../../state/session';
import { fixed, spacing, touchTarget, typography, useReducedMotion, useTheme } from '../../theme';
import { Badges, badge, spokenBadge } from './badge';
import { evaluator, useEvaluations } from './evaluations';
import { getPantry, usePantry } from './pantry';
import { daysSince, isOld, type Product, type Shelf } from './pantryStore';
import { ShelfNotice } from './ShelfNotice';
import { Board, Pack, Tape } from './Shelf';
import { TripShelf } from './TripShelf';

interface PantryScreenProps {
  client?: ApiClient;
  onScan: () => void;
  onType: () => void;
  onOpen: (id: string) => void;
  onOpenTrip: (item: TripItem) => void;
  onSection: (section: Section) => void;
  onSend: (personId?: string) => void;
}

interface ShelfRowProps {
  products: Product[];
  columns: number;
  /** Whose badges to show: everyone, or one person. */
  people: readonly Person[];
  onOpen: (id: string) => void;
  client: ApiClient;
}

const ShelfRow = memo(function ShelfRow({ products, columns, people, onOpen, client }: ShelfRowProps) {
  const { colors } = useTheme();
  const conditions = useAskedConditions();
  useEvaluations();
  useEffect(() => {
    // Rows mount as they come near the screen, so only those are asked for.
    evaluator.want(products, conditions, client);
  }, [client, conditions, products]);
  const width = `${100 / columns}%` as const;
  return (
    <View style={styles.row}>
      <View style={styles.items}>
        {products.map((product) => {
          const now = Date.now();
          const count = daysSince(product.checkedAt, now);
          const old = isOld(product, now);
          const shelf = t(`pantry.${product.shelf}`);
          const shown = badge(product, people, conditions);
          const label = [
            old ? t('pantry.itemOld', { name: product.name, shelf, count }) : t('pantry.itemLabel', { name: product.name, shelf }),
            ...spokenBadge(shown),
          ].join(' ');
          return (
            <Pressable
              key={product.id}
              testID="pantry-item"
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => onOpen(product.id)}
              style={({ pressed }) => [styles.item, { width }, pressed && styles.lifted]}
            >
              <View>
                <Pack product={product} height={132} />
                <Badges badge={shown} />
              </View>
              {old && (
                <View style={styles.age}>
                  <Text allowFontScaling={false} style={[typography.handwriting, { color: fixed.ink }]}>{t('pantry.age', { count })}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
      {/* Read out with the pack above. */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Board>
          <View style={styles.names}>
            {products.map(({ id, name }) => (
              <Text key={id} maxFontSizeMultiplier={1.6} numberOfLines={3} style={[styles.name, { width, color: colors.shelf.text }]}>{name}</Text>
            ))}
          </View>
        </Board>
      </View>
    </View>
  );
});

function FilterChip({ label, person, active, onPress }: { label: string; person?: Person; active: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, person && styles.personChip, { backgroundColor: active ? colors.text : colors.paper }]}
    >
      {person && <Avatar person={person} size={30} />}
      <Text style={[typography.body, styles.chipText, { color: active ? colors.paper : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

/** The app's home: what this home buys and what it does not. */
export function PantryScreen({ client = api, onScan, onType, onOpen, onOpenTrip, onSection, onSend }: PantryScreenProps) {
  const session = useSession();
  const { status, products } = usePantry();
  const looked = useTrip().length > 0;
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const columns = fontScale > 1.4 ? 2 : Math.max(3, Math.floor(Math.min(width, 640) / 140));
  const everyone = readyPeople(session);
  // The filter is on the active person, so the shelf and an opened result always speak about the same one.
  const [filtered, setFiltered] = useState(false);
  const chosen = filtered ? everyone.find(({ id }) => id === session.personId) : undefined;
  const shown = useMemo(() => {
    const ready = readyPeople(session);
    const one = filtered && ready.find(({ id }) => id === session.personId);
    return one ? [one] : ready;
  }, [filtered, session.people, session.personId]);

  useEffect(() => {
    void getPantry().load();
  }, []);

  useEffect(() => {
    if (getSession().catalog.length > 0) return;
    // Only names; a scan works without them, so a failure stays silent and the next screen tries again.
    client.listConditions().then(({ conditions }) => updateSession({ catalog: conditions }), () => undefined);
  }, [client]);

  const sections = useMemo(() => (['buy', 'avoid'] as const).flatMap((shelf) => {
    const items = products.filter((product) => product.shelf === shelf);
    const rows = Array.from({ length: Math.ceil(items.length / columns) }, (_, row) => items.slice(row * columns, (row + 1) * columns));
    return items.length > 0 ? [{ shelf, data: rows }] : [];
  }), [columns, products]);
  const renderItem = useCallback(({ item }: { item: Product[] }) => <ShelfRow products={item} columns={columns} people={shown} onOpen={onOpen} client={client} />, [client, columns, onOpen, shown]);
  const renderHeader = useCallback(({ section }: { section: { shelf: Shelf } }) => (
    <View accessibilityRole="header" accessible accessibilityLabel={t(`pantry.${section.shelf}`)} style={styles.tape}><Tape shelf={section.shelf} /></View>
  ), []);

  const empty = status === 'loading' ? (
    <ActivityIndicator accessibilityRole="progressbar" accessibilityLabel={t('startup.loading')} color={colors.accent} animating={!reduceMotion} hidesWhenStopped={false} style={styles.loading} />
  ) : status === 'error' ? (
    <View style={styles.empty}>
      <Text accessibilityLiveRegion="polite" style={[typography.body, styles.center, { color: colors.text }]}>{t('pantry.loadError')}</Text>
      <Button label={t('common.retry')} variant="text" onPress={() => void getPantry().load()} />
    </View>
  ) : looked ? <Button label={t('home.type')} variant="text" onPress={onType} /> : (
    <View style={styles.empty}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.emptyShelf}>
        <View style={styles.ghosts}>
          {[[70, 96], [58, 112], [80, 84]].map(([ghostWidth, ghostHeight]) => (
            <View key={ghostWidth} style={[styles.ghost, { width: ghostWidth, height: ghostHeight, borderColor: colors.shelf.edge }]} />
          ))}
        </View>
        <Board />
      </View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[styles.emptyTitle, { color: colors.text }]}>{t('pantry.emptyTitle')}</Text>
      <Text style={[typography.body, styles.center, { color: colors.muted }]}>{t('pantry.emptyBody')}</Text>
      <View style={styles.emptyActions}>
        <Button label={t('pantry.first')} onPress={onScan} />
        <Button label={t('home.type')} variant="text" onPress={onType} />
      </View>
    </View>
  );

  return (
    <Screen
      scroll={false}
      background={colors.shelf.room}
      bar={false}
      footer={<BottomBar active="pantry" onSection={onSection} onScan={onScan} />}
    >
      <SectionList
        sections={sections}
        keyExtractor={(row) => row[0].id}
        renderItem={renderItem}
        renderSectionHeader={renderHeader}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={(
          <>
            <View style={styles.head}>
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[styles.title, { color: colors.text }]}>{t('pantry.title')}</Text>
              {products.length > 0 && <RoundButton icon="share" label={t('list.screen')} onPress={() => onSend(chosen?.id)} />}
            </View>
            {everyone.length > 1 && (products.length > 0 || looked) && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('pantry.filter')} contentContainerStyle={styles.filter}>
                <FilterChip label={t('pantry.everyone')} active={!chosen} onPress={() => setFiltered(false)} />
                {everyone.map((person) => (
                  <FilterChip
                    key={person.id}
                    label={displayName(person)}
                    person={person}
                    active={person.id === chosen?.id}
                    onPress={() => {
                      setFiltered(true);
                      showPerson(person);
                    }}
                  />
                ))}
              </ScrollView>
            )}
            <TripShelf people={shown} client={client} onOpen={onOpenTrip} />
          </>
        )}
        ListFooterComponent={products.length > 0 || looked ? <ShelfNotice client={client} /> : null}
        ListEmptyComponent={empty}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingBottom: spacing.lg },
  head: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.sm },
  title: { flex: 1, fontSize: 38, lineHeight: 44, fontWeight: '800', letterSpacing: -0.6, paddingHorizontal: spacing.lg, paddingTop: 4 },
  filter: { gap: spacing.xs, paddingHorizontal: spacing.lg, paddingTop: 10 },
  chip: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: 22, paddingHorizontal: 14 },
  personChip: { paddingLeft: 7 },
  chipText: { fontWeight: '700' },
  tape: { paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  row: { marginBottom: spacing.sm },
  items: { flexDirection: 'row', alignItems: 'flex-end', minHeight: 156, paddingHorizontal: spacing.xs, paddingTop: 22 },
  item: { ...touchTarget, alignItems: 'center', justifyContent: 'flex-end' },
  lifted: { transform: [{ translateY: -6 }] },
  age: { position: 'absolute', top: -16, backgroundColor: fixed.white, paddingHorizontal: 9, transform: [{ rotate: '3deg' }], borderRadius: 2 },
  names: { flexDirection: 'row' },
  name: { fontSize: 14, lineHeight: 18, fontWeight: '700', textAlign: 'center', paddingHorizontal: 4 },
  loading: { marginTop: 80 },
  empty: { alignItems: 'center', gap: spacing.xs, paddingTop: spacing.xl },
  emptyShelf: { alignSelf: 'stretch' },
  ghosts: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'flex-end' },
  ghost: { borderWidth: 2.5, borderStyle: 'dashed', borderRadius: 10 },
  emptyTitle: { fontSize: 27, lineHeight: 33, fontWeight: '800', textAlign: 'center', marginTop: spacing.lg, paddingHorizontal: spacing.lg },
  center: { textAlign: 'center', maxWidth: 320 },
  emptyActions: { alignSelf: 'stretch', paddingHorizontal: spacing.lg, marginTop: spacing.md },
});
