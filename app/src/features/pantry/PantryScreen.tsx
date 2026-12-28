import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Avatar, displayName } from '../../components/Avatar';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Button } from '../../components/Button';
import { CardRow } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { RoundButton, Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { type Person, readyPeople, showPerson, useAskedConditions } from '../../state/people';
import { type TripItem, useTrip } from '../../state/trip';
import { getSession, updateSession, useSession } from '../../state/session';
import { fixed, spacing, touchTarget, typography, useReducedMotion, useTheme } from '../../theme';
import { conditionNames } from '../results/resultsModel';
import { BadgeLine, badge, spokenBadge } from './badge';
import { evaluator, useEvaluations } from './evaluations';
import { Pack } from './Pack';
import { getPantry, usePantry } from './pantry';
import { daysSince, isOld, type Product, type Shelf } from './pantryStore';
import { ShelfNotice } from './ShelfNotice';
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

interface ProductRowProps {
  product: Product;
  first: boolean;
  last: boolean;
  /** Whose results to show: everyone, or one person. */
  people: readonly Person[];
  onOpen: (id: string) => void;
  client: ApiClient;
}

const ProductRow = memo(function ProductRow({ product, first, last, people, onOpen, client }: ProductRowProps) {
  const { colors } = useTheme();
  const conditions = useAskedConditions();
  useEvaluations();
  useEffect(() => {
    // Rows mount as they come near the screen, so only those are asked for.
    evaluator.want([product], conditions, client);
  }, [client, conditions, product]);
  const now = Date.now();
  const count = daysSince(product.checkedAt, now);
  const old = isOld(product, now);
  const shelf = t(`pantry.${product.shelf}`);
  const shown = badge(product, people, conditions);
  return (
    <CardRow first={first} last={last}>
      <Pressable
        testID="pantry-item"
        accessibilityRole="button"
        accessibilityLabel={[
          old ? t('pantry.itemOld', { name: product.name, shelf, count }) : t('pantry.itemLabel', { name: product.name, shelf }),
          ...spokenBadge(shown),
        ].join(' ')}
        onPress={() => onOpen(product.id)}
        style={({ pressed }) => [styles.item, pressed && styles.dimmed]}
      >
        <Pack product={product} size={64} />
        <View style={styles.fill}>
          <Text maxFontSizeMultiplier={1.6} numberOfLines={3} style={[typography.heading, { color: colors.text }]}>{product.name}</Text>
          <BadgeLine badge={shown} />
          {old && <Text maxFontSizeMultiplier={1.6} style={[typography.note, { color: colors.muted }]}>{t('pantry.age', { count })}</Text>}
        </View>
        <Icon name="forward" size={18} color={colors.muted} />
      </Pressable>
    </CardRow>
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
      {person && <Avatar person={person} size={28} />}
      <Text style={[typography.body, styles.chipText, { color: active ? colors.paper : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

/** The app's home: what was scanned, what this home buys and what it does not. */
export function PantryScreen({ client = api, onScan, onType, onOpen, onOpenTrip, onSection, onSend }: PantryScreenProps) {
  const session = useSession();
  const { status, products } = usePantry();
  const looked = useTrip().length > 0;
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const everyone = readyPeople(session);
  // The filter is on the active person, so the list and an opened result always speak about the same one.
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
    const data = products.filter((product) => product.shelf === shelf);
    return data.length > 0 ? [{ shelf, data }] : [];
  }), [products]);
  const renderItem = useCallback(({ item, index, section }: { item: Product; index: number; section: { data: readonly Product[] } }) => (
    <ProductRow product={item} first={index === 0} last={index === section.data.length - 1} people={shown} onOpen={onOpen} client={client} />
  ), [client, onOpen, shown]);
  const renderHeader = useCallback(({ section }: { section: { shelf: Shelf } }) => (
    <Text accessibilityRole="header" style={[styles.section, { color: colors.text }]}>{t(`pantry.${section.shelf}`)}</Text>
  ), [colors.text]);

  const empty = status === 'loading' ? (
    <ActivityIndicator accessibilityRole="progressbar" accessibilityLabel={t('startup.loading')} color={colors.accent} animating={!reduceMotion} hidesWhenStopped={false} style={styles.loading} />
  ) : status === 'error' ? (
    <View style={styles.empty}>
      <Text accessibilityLiveRegion="polite" style={[typography.body, styles.center, { color: colors.text }]}>{t('pantry.loadError')}</Text>
      <Button label={t('common.retry')} variant="text" onPress={() => void getPantry().load()} />
    </View>
  ) : looked ? <Button label={t('home.type')} variant="text" onPress={onType} /> : (
    <View style={styles.first}>
      <View style={[styles.hero, { backgroundColor: fixed.brand }]}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[typography.display, styles.onBrand]}>{t('home.heroTitle')}</Text>
        <Text style={[typography.body, styles.softOnBrand]}>{t('home.heroBody')}</Text>
        <Button onBrand icon="scan" label={t('pantry.first')} onPress={onScan} />
      </View>
      <Button label={t('home.type')} variant="text" onPress={onType} />
      <Text accessibilityRole="header" style={[typography.section, styles.lookingFor, { color: colors.text }]}>{t('home.lookingFor')}</Text>
      <View>
        {everyone.map((person, index) => {
          const about = conditionNames(person.conditions, session.catalog).join(', ');
          return (
            <CardRow key={person.id} first={index === 0} last={index === everyone.length - 1}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('home.edit', { name: displayName(person), conditions: about })}
                onPress={() => onSection('family')}
                style={({ pressed }) => [styles.item, styles.personRow, pressed && styles.dimmed]}
              >
                <Avatar person={person} size={44} />
                <View style={styles.fill}>
                  <Text style={[typography.heading, { color: colors.text }]}>{displayName(person)}</Text>
                  <Text maxFontSizeMultiplier={1.4} style={[typography.note, { color: colors.muted }]}>{about}</Text>
                </View>
                <Icon name="forward" size={18} color={colors.muted} />
              </Pressable>
            </CardRow>
          );
        })}
      </View>
    </View>
  );

  return (
    <Screen scroll={false} background={colors.canvas} bar={false} tabs={<BottomBar active="pantry" onSection={onSection} onScan={onScan} />}>
      <SectionList
        sections={sections}
        keyExtractor={({ id }) => id}
        renderItem={renderItem}
        renderSectionHeader={renderHeader}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={(
          <>
            <View style={styles.head}>
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.largeTitle, styles.title, { color: colors.text }]}>{t('pantry.title')}</Text>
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
  fill: { flex: 1, gap: 3 },
  dimmed: { opacity: 0.6 },
  // The scan button stands above the bar, so the last row needs room under it.
  list: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingBottom: 44 },
  head: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.sm },
  title: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: 4 },
  filter: { gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: 10 },
  chip: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: 22, paddingHorizontal: 16 },
  personChip: { paddingLeft: 8 },
  chipText: { fontWeight: '600' },
  section: { ...typography.section, paddingHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: 10 },
  item: { ...touchTarget, minHeight: 88, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.sm },
  loading: { marginTop: 80 },
  empty: { alignItems: 'center', gap: spacing.xs, paddingTop: 72, paddingHorizontal: spacing.lg },
  center: { textAlign: 'center', maxWidth: 320 },
  first: { paddingTop: spacing.md, gap: 4 },
  hero: { marginHorizontal: spacing.md, borderRadius: 28, padding: 24, gap: spacing.md },
  onBrand: { color: fixed.white },
  softOnBrand: { color: fixed.onBrandMuted },
  lookingFor: { paddingHorizontal: spacing.lg, marginTop: spacing.sm, marginBottom: spacing.xs },
  personRow: { minHeight: 68 },
});
