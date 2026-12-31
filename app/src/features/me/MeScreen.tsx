import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Avatar, displayName } from '../../components/Avatar';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Button } from '../../components/Button';
import { CardRow } from '../../components/Card';
import { Icon, type IconName } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { readyPeople, useAskedConditions } from '../../state/people';
import { useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { type Filter, outcomeOf } from '../history/history';
import { useCatalogNames, useEntries } from '../history/useEntries';
import { evaluator, useEvaluations } from '../pantry/evaluations';
import { conditionNames } from '../results/resultsModel';

const OUTCOMES = ['NOT_SUITABLE', 'CAUTION', 'UNVERIFIED', 'NO_ISSUE_FOUND'] as const;

interface MeScreenProps {
  client?: ApiClient;
  onSection: (section: Section) => void;
  onScan: () => void;
  onPerson: (id: string) => void;
  onHistory: (filter: Filter) => void;
  onWords: () => void;
  onSettings: () => void;
  onOutcomes: () => void;
}

/** Who the app answers for, what was looked at so far, and the way to everything that is not used every day. */
export function MeScreen({ client = api, onSection, onScan, onPerson, onHistory, onWords, onSettings, onOutcomes }: MeScreenProps) {
  const session = useSession();
  const { colors } = useTheme();
  const { entries } = useEntries();
  const conditions = useAskedConditions();
  useEvaluations();
  useCatalogNames(client);
  useEffect(() => {
    evaluator.want(entries.map(({ product }) => product), conditions, client);
  }, [client, conditions, entries]);
  const people = readyPeople(session);
  // The one without a name is whoever holds the phone.
  const self = session.people.find(({ name, guest }) => name === null && !guest) ?? session.people.find(({ guest }) => !guest);
  const others = session.people.filter((person) => person !== self);
  const outcomes = entries.map((entry) => outcomeOf(entry, people, conditions));
  // Without these two lines the numbers would read as the whole.
  const waiting = entries.filter(({ id }) => evaluator.isPending(id)).length;
  const unanswered = entries.filter(({ product }) => evaluator.isUnavailable(product, conditions)).length;
  function askAgain() {
    evaluator.want(entries.map(({ product }) => product), conditions, client);
    evaluator.retry();
  }
  const names = (ids: readonly string[]) => (ids.length > 0 ? conditionNames(ids, session.catalog, session.conditionNames).join(', ') : t('family.noCondition'));
  const muted = [typography.note, { color: colors.muted }];
  const links: { icon: IconName; label: string; note?: string; onPress: () => void }[] = [
    { icon: 'notebook', label: t('section.notebook'), note: t('me.wordsNote'), onPress: onWords },
    { icon: 'eye', label: t('settings.guide'), onPress: onOutcomes },
    { icon: 'settings', label: t('section.settings'), note: t('me.settingsNote'), onPress: onSettings },
  ];

  return (
    <Screen background={colors.canvas} bar={false} wide tabs={<BottomBar active="me" onSection={onSection} onScan={onScan} />}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.largeTitle, styles.title, { color: colors.text }]}>{t('section.me')}</Text>
      {self && (
        <View style={[styles.card, { backgroundColor: colors.paper }]}>
          <View style={styles.self}>
            <Avatar person={self} size={60} />
            <View style={styles.fill}>
              <Text maxFontSizeMultiplier={1.7} style={[typography.section, { color: colors.text }]}>{displayName(self)}</Text>
              <Text maxFontSizeMultiplier={1.7} style={[typography.body, { color: colors.muted }]}>{names(self.conditions)}</Text>
            </View>
          </View>
          <Button variant="soft" label={t('me.edit')} accessibilityLabel={t('me.editLabel', { name: displayName(self) })} onPress={() => onPerson(self.id)} />
        </View>
      )}
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.section, styles.head, { color: colors.text }]}>{t('me.home')}</Text>
      {others.map((person, index) => (
        <CardRow key={person.id} first={index === 0} last={false}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${displayName(person)}. ${names(person.conditions)}`}
            onPress={() => onPerson(person.id)}
            style={({ pressed }) => [styles.row, pressed && styles.dimmed]}
          >
            <Avatar person={person} size={40} />
            <View style={styles.fill}>
              <Text style={[typography.heading, { color: colors.text }]}>{displayName(person)}</Text>
              <Text maxFontSizeMultiplier={1.7} style={muted}>{names(person.conditions)}</Text>
            </View>
            <Icon name="forward" size={18} color={colors.muted} />
          </Pressable>
        </CardRow>
      ))}
      <CardRow first={others.length === 0} last>
        <Pressable accessibilityRole="button" accessibilityLabel={t('me.family')} onPress={() => onSection('family')} style={({ pressed }) => [styles.row, pressed && styles.dimmed]}>
          <View style={styles.icon}><Icon name="family" color={colors.accent} /></View>
          <Text style={[typography.heading, styles.fill, { color: colors.accent }]}>{t('me.family')}</Text>
        </Pressable>
      </CardRow>
      {entries.length > 0 && (
        <>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.section, styles.head, { color: colors.text }]}>{t('me.soFar', { count: entries.length })}</Text>
          {waiting > 0 && <Text style={[muted, styles.note]}>{t('list.waiting', { count: waiting })}</Text>}
          {unanswered > 0 && (
            <View style={styles.note}>
              <Text accessibilityLiveRegion="polite" style={muted}>{t('me.unanswered', { count: unanswered })}</Text>
              <Button variant="text" align="start" label={t('common.retry')} onPress={askAgain} />
            </View>
          )}
          {OUTCOMES.map((outcome, index) => {
            const count = outcomes.filter((each) => each === outcome).length;
            return (
              <CardRow key={outcome} first={index === 0} last={index === OUTCOMES.length - 1}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t(`outcome.${outcome}`)}. ${t('history.count', { count })}`}
                  onPress={() => onHistory(outcome)}
                  style={({ pressed }) => [styles.row, styles.small, pressed && styles.dimmed]}
                >
                  <View style={styles.icon}><OutcomeIcon outcome={outcome} size={24} /></View>
                  <Text maxFontSizeMultiplier={1.7} style={[typography.body, styles.fill, { color: colors.text }]}>{t(`outcome.${outcome}`)}</Text>
                  <Text maxFontSizeMultiplier={1.7} style={[typography.heading, { color: colors.text }]}>{count}</Text>
                </Pressable>
              </CardRow>
            );
          })}
        </>
      )}
      <View style={styles.gap} />
      {links.map(({ icon, label, note, onPress }, index) => (
        <CardRow key={label} first={index === 0} last={index === links.length - 1}>
          <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={note} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.dimmed]}>
            <View style={styles.icon}><Icon name={icon} color={colors.text} /></View>
            <View style={styles.fill}>
              <Text style={[typography.heading, { color: colors.text }]}>{label}</Text>
              {note && <Text maxFontSizeMultiplier={1.7} style={muted}>{note}</Text>}
            </View>
            <Icon name="forward" size={18} color={colors.muted} />
          </Pressable>
        </CardRow>
      ))}
      <Text style={[muted, styles.privacy]}>{t('me.privacy')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  title: { paddingHorizontal: spacing.lg, paddingTop: 4, marginBottom: spacing.md },
  card: { marginHorizontal: spacing.md, borderRadius: 20, padding: spacing.md, gap: spacing.md },
  self: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  head: { paddingHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: 10 },
  row: { ...touchTarget, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.sm },
  small: { minHeight: 52, paddingVertical: spacing.xs },
  icon: { width: 40, alignItems: 'center' },
  note: { paddingHorizontal: spacing.lg, marginBottom: 10 },
  gap: { height: spacing.xl },
  dimmed: { opacity: 0.6 },
  privacy: { textAlign: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.lg },
});
