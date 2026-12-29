import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { displayName } from '../../components/Avatar';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Icon } from '../../components/Icon';
import { RoundButton, Screen } from '../../components/Screen';
import { Text, TextInput } from '../../components/Text';
import { t } from '../../i18n';
import { readyPeople, showPerson, useAskedConditions } from '../../state/people';
import { getSession, useSession } from '../../state/session';
import { useSettings } from '../../state/settings';
import { clearLooked, type TripItem } from '../../state/trip';
import { spacing, touchTarget, typography, useReducedMotion, useTheme } from '../../theme';
import { evaluator, useEvaluations } from '../pantry/evaluations';
import { getPantry } from '../pantry/pantry';
import { ShelfNotice } from '../pantry/ShelfNotice';
import { EntryRow } from './EntryRow';
import { type Entry, type Filter, filterEntries, FILTERS, type Period, periodOf, personToShow } from './history';
import { HistoryQuestion } from './HistoryQuestion';
import { useCatalogNames, useEntries } from './useEntries';

interface HistoryScreenProps {
  client?: ApiClient;
  /** What to show first, when another page leads here. */
  filter?: Filter;
  /** A product already chosen to be compared. */
  compareWith?: string;
  onScan: () => void;
  onType: () => void;
  onOpen: (id: string) => void;
  onOpenTrip: (item: TripItem) => void;
  onSection: (section: Section) => void;
  onSend: (personId?: string) => void;
  onCompare: (first: string, second: string) => void;
}

const PERIODS: readonly Period[] = ['today', 'yesterday', 'week', 'older'];
const OUTCOMES = ['NOT_SUITABLE', 'CAUTION', 'UNVERIFIED', 'NO_ISSUE_FOUND'] as const;
const outcomeFilter = (filter: Filter) => OUTCOMES.find((outcome) => outcome === filter);

/** Every product that was looked at, by day, with what it means for the people at home. */
export function HistoryScreen({
  client = api, filter: wanted = 'all', compareWith, onScan, onType, onOpen, onOpenTrip, onSection, onSend, onCompare,
}: HistoryScreenProps) {
  const session = useSession();
  const { entries, status, now } = useEntries();
  const { history } = useSettings();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const conditions = useAskedConditions();
  const answers = useEvaluations();
  useCatalogNames(client);
  const everyone = readyPeople(session);
  // The choice is the active person, so the list and an opened result always speak about the same one.
  const [onePerson, setOnePerson] = useState(false);
  const chosen = onePerson ? everyone.find(({ id }) => id === session.personId) : undefined;
  const people = useMemo(() => {
    const ready = readyPeople(session);
    const one = onePerson && ready.find(({ id }) => id === session.personId);
    return one ? [one] : ready;
  }, [onePerson, session.people, session.personId]);
  const [filter, setFilter] = useState<Filter>(wanted);
  // A filter another page asked for stands next to "Hepsi"; further right it would be off the screen, and products would only seem to be missing.
  const [filters] = useState(() => [...new Set<Filter>(['all', wanted, ...FILTERS])]);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<readonly string[] | null>(compareWith ? [compareWith] : null);
  const chosenIds = picked?.filter((id) => entries.some((entry) => entry.id === id)) ?? null;

  // Those filters need every answer, not only the rows on screen.
  const asksAll = filter === 'good' || outcomeFilter(filter) !== undefined;
  useEffect(() => {
    if (asksAll) evaluator.want(entries.map(({ product }) => product), conditions, client);
  }, [asksAll, client, conditions, entries]);

  const shown = useMemo(
    () => filterEntries(entries, { filter, query, people, conditions }),
    // `answers` changes with every new answer; the filter reads it through the evaluator.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [answers, conditions, entries, filter, people, query],
  );
  const sections = useMemo(() => PERIODS.flatMap((period) => {
    const data = shown.filter(({ at }) => periodOf(at, now) === period);
    return data.length > 0 ? [{ period, data }] : [];
  }), [now, shown]);
  const waiting = asksAll && entries.some(({ id }) => evaluator.isPending(id));
  // Without an answer a product fits no such filter. Left unsaid, "Uygun değil" would look as if there were none.
  const unanswered = asksAll ? entries.filter(({ product }) => evaluator.isUnavailable(product, conditions)).length : 0;
  function askAgain() {
    evaluator.want(entries.map(({ product }) => product), conditions, client);
    evaluator.retry();
  }

  const open = useCallback((entry: Entry) => {
    if (picked) {
      setPicked((before) => (!before ? before : before.includes(entry.id) ? before.filter((id) => id !== entry.id) : [...before.slice(-1), entry.id]));
      return;
    }
    if (!entry.item) return onOpen(entry.id);
    const person = personToShow(entry, people, conditions, getSession().personId);
    if (person) showPerson(person);
    return onOpenTrip(entry.item);
  }, [conditions, onOpen, onOpenTrip, people, picked]);

  const renderItem = useCallback(({ item, index, section }: { item: Entry; index: number; section: { data: readonly Entry[] } }) => (
    <EntryRow
      entry={item} first={index === 0} last={index === section.data.length - 1} people={people} client={client} onOpen={open}
      picked={picked ? picked.includes(item.id) : undefined}
    />
  ), [client, open, people, picked]);
  const renderHead = useCallback(({ section: { period, data } }: { section: { period: Period; data: readonly Entry[] } }) => (
    <View style={styles.section}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.section, styles.fill, { color: colors.text }]}>{t(`history.${period}`)}</Text>
      <Text maxFontSizeMultiplier={1.4} style={[typography.note, { color: colors.muted }]}>{t('history.count', { count: data.length })}</Text>
    </View>
  ), [colors.muted, colors.text]);

  function confirmClear() {
    Alert.alert(t('trip.clearTitle'), t('trip.clearBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('trip.clearConfirm'), style: 'destructive', onPress: clearLooked },
    ]);
  }

  const any = entries.length > 0;
  const loose = entries.some(({ item, favourite }) => item && !favourite);
  const empty = any ? (
    <View style={styles.empty}>
      <Icon name="search" size={36} color={colors.muted} />
      <Text accessibilityLiveRegion="polite" style={[typography.heading, styles.center, { color: colors.text }]}>{t(waiting ? 'pantry.pending' : unanswered > 0 ? 'pantry.unavailable' : 'history.noMatch')}</Text>
      <Button variant="text" label={t('history.showAll')} onPress={() => { setFilter('all'); setQuery(''); }} />
    </View>
  ) : status === 'loading' ? (
    <ActivityIndicator accessibilityRole="progressbar" accessibilityLabel={t('startup.loading')} color={colors.accent} animating={!reduceMotion} hidesWhenStopped={false} style={styles.loading} />
  ) : status === 'ready' ? (
    <View style={styles.empty}>
      <Icon name="history" size={48} color={colors.muted} />
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.section, styles.center, { color: colors.text }]}>{t('history.emptyTitle')}</Text>
      <Text style={[typography.body, styles.center, { color: colors.muted }]}>{t('history.emptyBody')}</Text>
      <Button icon="scan" label={t('pantry.first')} onPress={onScan} />
      <Button label={t('home.type')} variant="text" onPress={onType} />
    </View>
  ) : null;

  return (
    <Screen
      scroll={false}
      background={colors.canvas}
      bar={false}
      footer={chosenIds && (entries.length < 2 ? <Button icon="scan" label={t('compare.scan')} onPress={onScan} /> : (
        <Button
          disabled={chosenIds.length < 2}
          label={chosenIds.length < 2 ? t('compare.more', { count: 2 - chosenIds.length }) : t('compare.show')}
          onPress={() => {
            setPicked(null);
            onCompare(chosenIds[0], chosenIds[1]);
          }}
        />
      ))}
      tabs={chosenIds ? undefined : <BottomBar active="history" onSection={onSection} onScan={onScan} />}
    >
      <SectionList
        sections={sections}
        keyExtractor={({ id }) => id}
        renderItem={renderItem}
        renderSectionHeader={renderHead}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={(
          <>
            <View style={styles.head}>
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.largeTitle, styles.title, { color: colors.text }]}>{t(chosenIds ? 'compare.pick' : 'section.history')}</Text>
              {chosenIds ? <RoundButton icon="close" label={t('common.cancel')} onPress={() => setPicked(null)} /> : (
                <>
                  {entries.length > 1 && <RoundButton icon="compare" label={t('compare.start')} onPress={() => setPicked([])} />}
                  {entries.some(({ favourite }) => favourite) && <RoundButton icon="share" label={t('list.screen')} onPress={() => onSend(chosen?.id)} />}
                </>
              )}
            </View>
            {status === 'error' && (
              <View style={styles.error}>
                <Text accessibilityLiveRegion="polite" style={[typography.body, styles.center, { color: colors.text }]}>{t('pantry.loadError')}</Text>
                <Button label={t('common.retry')} variant="text" onPress={() => void getPantry().load()} />
              </View>
            )}
            {!chosenIds && <HistoryQuestion />}
            {any && (
              <>
                <View style={[styles.search, { backgroundColor: colors.paper }]}>
                  <Icon name="search" size={20} color={colors.muted} />
                  <TextInput
                    accessibilityLabel={t('history.search')}
                    placeholder={t('history.search')}
                    placeholderTextColor={colors.muted}
                    value={query}
                    onChangeText={setQuery}
                    autoCorrect={false}
                    returnKeyType="search"
                    style={[typography.body, styles.input, { color: colors.text }]}
                  />
                  {query !== '' && <RoundButton icon="close" label={t('history.clearSearch')} color={colors.muted} onPress={() => setQuery('')} />}
                </View>
                {everyone.length > 1 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('pantry.filter')} contentContainerStyle={styles.chips}>
                    <Chip label={t('pantry.everyone')} active={!chosen} onPress={() => setOnePerson(false)} />
                    {everyone.map((person) => (
                      <Chip
                        key={person.id}
                        label={displayName(person)}
                        person={person}
                        active={person.id === chosen?.id}
                        onPress={() => {
                          setOnePerson(true);
                          showPerson(person);
                        }}
                      />
                    ))}
                  </ScrollView>
                )}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('history.filter')} contentContainerStyle={styles.chips}>
                  {filters.map((each) => (
                    <Chip key={each} label={t(`history.filter.${each}`)} outcome={outcomeFilter(each)} active={each === filter} onPress={() => setFilter(each)} />
                  ))}
                </ScrollView>
                {unanswered > 0 && (
                  <View style={styles.error}>
                    <Text accessibilityLiveRegion="polite" style={[typography.body, styles.center, { color: colors.text }]}>{t('history.unanswered', { count: unanswered })}</Text>
                    <Button label={t('common.retry')} variant="text" onPress={askAgain} />
                  </View>
                )}
              </>
            )}
          </>
        )}
        ListFooterComponent={any && !chosenIds ? (
          <>
            {loose && (
              <View style={styles.foot}>
                <Text style={[typography.note, styles.center, { color: colors.muted }]}>{t(history === 'keep' ? 'history.keptNote' : 'trip.note')}</Text>
                <Button variant="text" label={t('trip.clear')} onPress={confirmClear} />
              </View>
            )}
            <ShelfNotice client={client} />
          </>
        ) : null}
        ListEmptyComponent={empty}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The scan button stands above the bar, so the last row needs room under it.
  list: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingBottom: 44 },
  head: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.sm },
  title: { flex: 1, paddingLeft: spacing.lg, paddingTop: 4 },
  error: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  search: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginHorizontal: spacing.md, marginTop: spacing.md, borderRadius: 14, paddingLeft: spacing.sm },
  input: { flex: 1, minHeight: 48, paddingVertical: 8 },
  chips: { gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: 10 },
  section: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs, paddingHorizontal: spacing.lg, marginTop: spacing.lg, marginBottom: 10 },
  loading: { marginTop: 80 },
  empty: { alignItems: 'center', gap: spacing.sm, paddingTop: 64, paddingHorizontal: spacing.lg },
  center: { textAlign: 'center' },
  foot: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
});
