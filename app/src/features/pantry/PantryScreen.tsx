import { memo, useCallback, useEffect, useMemo } from 'react';
import { ActivityIndicator, Pressable, SectionList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { RoundButton, Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { getSession, updateSession, useSession } from '../../state/session';
import { fixed, spacing, touchTarget, typography, useReducedMotion, useTheme } from '../../theme';
import { getPantry, usePantry } from './pantry';
import { isOld, monthsSince, type Product, type Shelf } from './pantryStore';
import { Board, Pack, Tape } from './Shelf';

interface PantryScreenProps {
  client?: ApiClient;
  onScan: () => void;
  onType: () => void;
  onOpen: (id: string) => void;
  onPerson: () => void;
  onSettings: () => void;
}

const ShelfRow = memo(function ShelfRow({ products, columns, onOpen }: { products: Product[]; columns: number; onOpen: (id: string) => void }) {
  const { colors } = useTheme();
  const width = `${100 / columns}%` as const;
  return (
    <View style={styles.row}>
      <View style={styles.items}>
        {products.map((product) => {
          const count = monthsSince(product.checkedAt);
          const old = isOld(product);
          const shelf = t(`pantry.${product.shelf}`);
          return (
            <Pressable
              key={product.id}
              testID="pantry-item"
              accessibilityRole="button"
              accessibilityLabel={old ? t('pantry.itemOld', { name: product.name, shelf, count }) : t('pantry.itemLabel', { name: product.name, shelf })}
              onPress={() => onOpen(product.id)}
              style={({ pressed }) => [styles.item, { width }, pressed && styles.lifted]}
            >
              <Pack product={product} height={132} />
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
              <Text key={id} numberOfLines={2} style={[styles.name, { width, color: colors.shelf.text }]}>{name}</Text>
            ))}
          </View>
        </Board>
      </View>
    </View>
  );
});

/** The app's home: what this home buys and what it does not. */
export function PantryScreen({ client = api, onScan, onType, onOpen, onPerson, onSettings }: PantryScreenProps) {
  const { personName } = useSession();
  const { status, products } = usePantry();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const columns = fontScale > 1.4 ? 2 : Math.max(3, Math.floor(Math.min(width, 640) / 140));
  const name = personName ?? t('who.selfShort');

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
  const renderItem = useCallback(({ item }: { item: Product[] }) => <ShelfRow products={item} columns={columns} onOpen={onOpen} />, [columns, onOpen]);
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
  ) : (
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
      left={(
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('home.person', { name })}
          onPress={onPerson}
          style={({ pressed }) => [styles.person, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
        >
          <View style={styles.avatar}><Text allowFontScaling={false} style={styles.initial}>{name[0].toLocaleUpperCase('tr-TR')}</Text></View>
          <Text maxFontSizeMultiplier={1.6} numberOfLines={1} style={[typography.body, styles.personName, { color: colors.text }]}>{name}</Text>
        </Pressable>
      )}
      right={<RoundButton icon="settings" label={t('settings.title')} onPress={onSettings} />}
      footer={(
        <View style={styles.bar}>
          <View accessible accessibilityRole="tab" accessibilityLabel={t('pantry.title')} accessibilityState={{ selected: true }}
            style={[styles.tab, { backgroundColor: colors.paper }]}
          >
            <Icon name="shelf" size={25} color={colors.text} />
            <Text maxFontSizeMultiplier={1.4} style={[styles.tabText, { color: colors.text }]}>{t('pantry.title')}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('pantry.scan')}
            onPress={onScan}
            style={({ pressed }) => [styles.scan, { backgroundColor: colors.accent }, pressed && styles.pressed]}
          >
            <Icon name="scan" size={30} color={colors.onAccent} />
            <Text maxFontSizeMultiplier={1.4} style={[styles.scanText, { color: colors.onAccent }]}>{t('pantry.scan')}</Text>
          </Pressable>
        </View>
      )}
    >
      <SectionList
        sections={sections}
        keyExtractor={(row) => row[0].id}
        renderItem={renderItem}
        renderSectionHeader={renderHeader}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[styles.title, { color: colors.text }]}>{t('pantry.title')}</Text>}
        ListEmptyComponent={empty}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingBottom: spacing.lg },
  title: { fontSize: 38, lineHeight: 44, fontWeight: '800', letterSpacing: -0.6, paddingHorizontal: spacing.lg, paddingTop: 4 },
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
  person: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: 22, paddingLeft: 5, paddingRight: spacing.md },
  personName: { fontWeight: '700' },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: fixed.yellow, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 17, fontWeight: '800', color: fixed.ink },
  dimmed: { opacity: 0.6 },
  pressed: { transform: [{ scale: 0.97 }] },
  bar: { flexDirection: 'row', gap: 10 },
  tab: { ...touchTarget, minHeight: 66, flex: 1, borderRadius: 33, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  scan: { ...touchTarget, minHeight: 66, flex: 2, flexDirection: 'row', gap: 10, borderRadius: 33, alignItems: 'center', justifyContent: 'center' },
  scanText: { fontSize: 20, lineHeight: 26, fontWeight: '800' },
});
