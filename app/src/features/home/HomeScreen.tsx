import { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Avatar, displayName } from '../../components/Avatar';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Button } from '../../components/Button';
import { CardRow } from '../../components/Card';
import { ConditionImage } from '../../components/ConditionImage';
import { Icon } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { readyPeople, showPerson, useAskedConditions } from '../../state/people';
import { getSession, useSession } from '../../state/session';
import { useSettings } from '../../state/settings';
import type { TripItem } from '../../state/trip';
import { fixed, spacing, touchTarget, typography, useTheme } from '../../theme';
import { daysAgo, type Entry, type Filter, isGood, personToShow, ringOf } from '../history/history';
import { EntryRow } from '../history/EntryRow';
import { HistoryQuestion } from '../history/HistoryQuestion';
import { useCatalogNames, useEntries } from '../history/useEntries';
import { Ring } from '../nutrition/NutritionRing';
import { evaluator, useEvaluations } from '../pantry/evaluations';
import { PackPicture } from '../pantry/Pack';
import { getPantry } from '../pantry/pantry';
import { ShelfNotice } from '../pantry/ShelfNotice';
import { conditionNames } from '../results/resultsModel';
import { tipOfDay, TIPS } from './tips';

const RECENT = 3;
const WEEK = 7;

interface HomeScreenProps {
  client?: ApiClient;
  onScan: () => void;
  onType: () => void;
  onOpen: (id: string) => void;
  onOpenTrip: (item: TripItem) => void;
  onSection: (section: Section) => void;
  onHistory: (filter?: Filter) => void;
}

function Head({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.head}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.section, styles.grow, { color: colors.text }]}>{title}</Text>
      {action && onPress && <Button variant="text" label={action} onPress={onPress} />}
    </View>
  );
}

/** How much was looked at on each of the last seven days, and how much of it reads well. */
function Week({ entries, now, client, onHistory }: { entries: readonly Entry[]; now: number; client: ApiClient; onHistory: (filter?: Filter) => void }) {
  const { colors } = useTheme();
  const { ring } = useSettings();
  const conditions = useAskedConditions();
  useEvaluations();
  const week = useMemo(() => entries.filter(({ at }) => daysAgo(at, now) < WEEK), [entries, now]);
  useEffect(() => {
    evaluator.want(week.map(({ product }) => product), conditions, client);
  }, [client, conditions, week]);
  const days = Array.from({ length: WEEK }, (_, index) => week.filter(({ at }) => daysAgo(at, now) === WEEK - 1 - index).length);
  const most = Math.max(1, ...days);
  const good = week.filter((entry) => isGood(entry, conditions));
  const best = good[0];
  // "Şimdilik yok" is only true once every product has its answer.
  const open = good.length > 0 ? null : week.some(({ id }) => evaluator.isPending(id)) ? 'pantry.pending'
    : week.some(({ product }) => evaluator.isUnavailable(product, conditions)) ? 'pantry.unavailable' : null;
  const values = best && ringOf(best.product, conditions);
  const number = [styles.number, { color: colors.text }];
  const muted = [typography.note, { color: colors.muted }];
  return (
    <View style={styles.pair}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('home.week')}. ${t('history.count', { count: week.length })}`}
        onPress={() => onHistory()}
        style={({ pressed }) => [styles.card, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
      >
        <Text maxFontSizeMultiplier={1.4} style={[muted, styles.bold]}>{t('home.week')}</Text>
        <Text maxFontSizeMultiplier={1.4} style={number}>{week.length}</Text>
        <Text maxFontSizeMultiplier={1.4} style={muted}>{t('home.products')}</Text>
        <View style={styles.bars}>
          {days.map((count, index) => (
            <View key={index} style={[styles.bar, { height: Math.max(4, (count / most) * 34), backgroundColor: index === WEEK - 1 ? colors.accent : colors.ringRest }]} />
          ))}
        </View>
      </Pressable>
      {ring && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('history.filter.good')}. ${open ? t(open) : t('history.count', { count: good.length })}`}
          onPress={() => onHistory('good')}
          style={({ pressed }) => [styles.card, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
        >
          <Text maxFontSizeMultiplier={1.4} style={[muted, styles.bold]}>{t('history.filter.good')}</Text>
          <Text maxFontSizeMultiplier={1.4} style={number}>{open ? '–' : good.length}</Text>
          <Text maxFontSizeMultiplier={1.4} style={muted}>{t(open ?? (best ? 'home.products' : 'home.goodNone'))}</Text>
          {best && values && (
            <View style={styles.best}>
              <PackPicture name={best.product.name} uri={best.product.picture ?? null} size={38} />
              <Ring values={values} size={38} />
            </View>
          )}
        </Pressable>
      )}
    </View>
  );
}

function Tip({ now }: { now: number }) {
  const { colors } = useTheme();
  const today = tipOfDay(now);
  const [step, setStep] = useState(0);
  const [failed, setFailed] = useState(false);
  const tip = TIPS[(today + step) % TIPS.length];
  return (
    <>
      <Head title={t('home.tip')} action={t('home.tipNext')} onPress={() => setStep(step + 1)} />
      <View testID="tip" style={[styles.tip, { backgroundColor: colors.paper }]}>
        <ConditionImage conditionId={tip.drawing} size={60} />
        <View style={styles.fill}>
          <Text maxFontSizeMultiplier={1.7} style={[typography.heading, { color: colors.text }]}>{t(`tip.${tip.key}`)}</Text>
          <Text maxFontSizeMultiplier={1.7} style={[typography.body, { color: colors.muted }]}>{t(`tip.${tip.key}Body`)}</Text>
          <Pressable accessibilityRole="link" onPress={() => { setFailed(false); Linking.openURL(tip.url).catch(() => setFailed(true)); }} style={styles.source}>
            <Text maxFontSizeMultiplier={1.7} style={[typography.note, styles.underline, { color: colors.muted }]}>{t('tip.source', { name: t(`tip.${tip.key}Source`) })}</Text>
          </Pressable>
          {failed && <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.7} style={[typography.note, { color: colors.danger }]}>{t('sources.error')}</Text>}
        </View>
      </View>
    </>
  );
}

/** The first page: one clear thing to do, and below it what was looked at last. */
export function HomeScreen({ client = api, onScan, onType, onOpen, onOpenTrip, onSection, onHistory }: HomeScreenProps) {
  const session = useSession();
  const { entries, status, now } = useEntries();
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const conditions = useAskedConditions();
  useCatalogNames(client);
  const people = useMemo(() => readyPeople(session), [session.people]);
  const any = entries.length > 0;
  // Pictures of what this home really looked at; large text needs their place.
  const pictures = fontScale < 1.3 ? [...new Set(entries.flatMap(({ product }) => product.picture ?? []))].slice(0, 2) : [];
  const recent = entries.slice(0, RECENT);

  function open(entry: Entry) {
    if (!entry.item) return onOpen(entry.id);
    const person = personToShow(entry, people, conditions, getSession().personId);
    if (person) showPerson(person);
    return onOpenTrip(entry.item);
  }

  return (
    <Screen background={colors.canvas} bar={false} wide tabs={<BottomBar active="home" onSection={onSection} onScan={onScan} />}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.section, styles.brand, { color: colors.text }]}>NutriScan</Text>
      <View style={[styles.hero, { backgroundColor: fixed.brand }]}>
        {pictures.map((uri, index) => (
          <View key={uri} style={[styles.picture, index === 0 ? styles.pictureFront : styles.pictureBack]}><Image source={{ uri }} fadeDuration={0} style={styles.fillPicture} /></View>
        ))}
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[typography.display, styles.onBrand, pictures.length > 0 && styles.beside]}>{t('home.heroTitle')}</Text>
        <Text style={[typography.body, styles.softOnBrand, pictures.length > 0 && styles.beside]}>{t(people.length > 1 ? 'home.heroBodyAll' : 'home.heroBody')}</Text>
        <Button onBrand icon="scan" label={t(any ? 'home.scan' : 'pantry.first')} onPress={onScan} />
        <Button onBrand variant="text" label={t('home.type')} onPress={onType} />
      </View>
      <HistoryQuestion />
      {status === 'error' && (
        <View style={styles.error}>
          <Text accessibilityLiveRegion="polite" style={[typography.body, styles.center, { color: colors.text }]}>{t('pantry.loadError')}</Text>
          <Button label={t('common.retry')} variant="text" onPress={() => void getPantry().load()} />
        </View>
      )}
      {any ? (
        <>
          <Head title={t('home.recent')} action={t('home.all')} onPress={() => onHistory()} />
          {recent.map((entry, index) => (
            <EntryRow key={entry.id} plain entry={entry} first={index === 0} last={index === recent.length - 1} people={people} client={client} onOpen={open} />
          ))}
          <Week entries={entries} now={now} client={client} onHistory={onHistory} />
        </>
      ) : (
        <>
          <Head title={t('home.lookingFor')} />
          {people.map((person, index) => {
            const about = conditionNames(person.conditions, session.catalog, session.conditionNames).join(', ');
            return (
              <CardRow key={person.id} first={index === 0} last={index === people.length - 1}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('home.edit', { name: displayName(person), conditions: about })}
                  onPress={() => onSection('family')}
                  style={({ pressed }) => [styles.person, pressed && styles.dimmed]}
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
        </>
      )}
      <Tip now={now} />
      {any && <ShelfNotice client={client} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 3 },
  grow: { flex: 1 },
  bold: { fontWeight: '700' },
  center: { textAlign: 'center' },
  dimmed: { opacity: 0.6 },
  brand: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.sm, fontWeight: '800' },
  hero: { marginHorizontal: spacing.md, borderRadius: 28, padding: 24, paddingBottom: spacing.sm, gap: spacing.sm, overflow: 'hidden' },
  beside: { maxWidth: '64%' },
  onBrand: { color: fixed.white },
  softOnBrand: { color: fixed.onBrandMuted },
  picture: { position: 'absolute', width: 104, height: 104, borderRadius: 20, overflow: 'hidden', backgroundColor: fixed.white, borderWidth: 3, borderColor: fixed.white },
  pictureFront: { right: 26, top: 96, transform: [{ rotate: '-7deg' }], zIndex: 1 },
  pictureBack: { right: -14, top: 24, transform: [{ rotate: '10deg' }] },
  fillPicture: { width: '100%', height: '100%', resizeMode: 'contain' },
  error: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', minHeight: 48, paddingHorizontal: spacing.lg, marginTop: spacing.md },
  pair: { flexDirection: 'row', gap: spacing.sm, marginHorizontal: spacing.md, marginTop: spacing.sm },
  card: { ...touchTarget, flex: 1, borderRadius: 20, padding: spacing.md, minHeight: 140 },
  number: { fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -0.5 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 34, marginTop: 'auto' },
  bar: { flex: 1, borderRadius: 3 },
  best: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 'auto' },
  tip: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginHorizontal: spacing.md, borderRadius: 20, padding: spacing.md },
  source: { ...touchTarget, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  person: { ...touchTarget, minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.sm },
});
