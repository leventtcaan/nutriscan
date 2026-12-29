import { useEffect } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Avatar, displayName } from '../../components/Avatar';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { CardRow } from '../../components/Card';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { type Person, useAskedConditions } from '../../state/people';
import { useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { evaluator, useEvaluations, worstFor } from '../pantry/evaluations';
import { ShelfNotice } from '../pantry/ShelfNotice';
import { getPantry, usePantry } from '../pantry/pantry';
import { untilText } from '../guest/guestCode';
import { conditionNames } from '../results/resultsModel';

interface FamilyScreenProps {
  client?: ApiClient;
  /** Opened from a result: the way back stands in place of the bar, so no other product is started on top of that result. */
  onBack?: () => void;
  onPerson: (id: string) => void;
  onAdd: () => void;
  onGuest: () => void;
  onSection: (section: Section) => void;
  onScan: () => void;
}

export function FamilyScreen({ client = api, onBack, onPerson, onAdd, onGuest, onSection, onScan }: FamilyScreenProps) {
  const { people, catalog, conditionNames: remembered } = useSession();
  const { products } = usePantry();
  useEvaluations();
  const { colors } = useTheme();
  const asked = useAskedConditions();

  useEffect(() => {
    void getPantry().load();
  }, []);
  useEffect(() => {
    evaluator.want(products, asked, client);
  }, [asked, client, products]);

  function renderPerson({ item: person, index }: { item: Person; index: number }) {
    const outcomes = products.map((product) => worstFor(person, evaluator.outcomes(product, asked)));
    // A count over only some of the products would read as the whole, so it waits for all of them.
    const count = outcomes.every(Boolean) ? outcomes.filter((outcome) => outcome === 'NOT_SUITABLE').length : 0;
    const detail = person.conditions.length > 0 ? conditionNames(person.conditions, catalog, remembered).join(', ') : t('family.noCondition');
    const visit = person.guest ? t('guest.until', { until: untilText(person.guest.until) }) : null;
    const warning = count > 0 ? t('family.notSuitable', { count }) : null;
    return (
      <CardRow first={index === 0} last={index === people.length - 1}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[displayName(person), visit, detail, warning].filter(Boolean).join('. ')}
        onPress={() => onPerson(person.id)}
        style={({ pressed }) => [styles.person, pressed && styles.dimmed]}
      >
        <Avatar person={person} size={52} />
        <View style={styles.fill}>
          <Text style={[styles.name, { color: colors.text }]}>{displayName(person)}</Text>
          {visit && <Text maxFontSizeMultiplier={1.75} style={[typography.note, styles.strong, { color: colors.accent }]}>{visit}</Text>}
          <Text maxFontSizeMultiplier={1.75} style={[typography.note, { color: colors.muted }]}>{detail}</Text>
          {warning && (
            <View style={styles.warning}>
              <OutcomeIcon outcome="NOT_SUITABLE" size={18} />
              <Text maxFontSizeMultiplier={1.75} style={[typography.note, styles.strong, styles.shrink, { color: colors.text }]}>{warning}</Text>
            </View>
          )}
        </View>
        <Icon name="forward" size={18} color={colors.muted} />
      </Pressable>
      </CardRow>
    );
  }

  return (
    <Screen
      scroll={false}
      bar={onBack !== undefined}
      background={colors.canvas}
      onBack={onBack}
      tabs={onBack ? undefined : <BottomBar active="family" onSection={onSection} onScan={onScan} />}
    >
      <FlatList
        data={people}
        keyExtractor={({ id }) => id}
        renderItem={renderPerson}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.largeTitle, styles.title, { color: colors.text }]}>{t('section.family')}</Text>}
        ListFooterComponent={(
          <>
          <View style={styles.adding}>
            <CardRow first last={false}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('family.add')} onPress={onAdd} style={({ pressed }) => [styles.add, pressed && styles.dimmed]}>
                <View style={styles.plus}><Icon name="plus" size={26} color={colors.accent} /></View>
                <Text style={[typography.heading, styles.fill, { color: colors.accent }]}>{t('family.add')}</Text>
              </Pressable>
            </CardRow>
            <CardRow first={false} last>
              <Pressable accessibilityRole="button" accessibilityLabel={t('guest.add')} accessibilityHint={t('guest.addNote')} onPress={onGuest} style={({ pressed }) => [styles.add, pressed && styles.dimmed]}>
                <View style={styles.plus}><Icon name="scan" size={24} color={colors.accent} /></View>
                <View style={styles.fill}>
                  <Text style={[typography.heading, { color: colors.accent }]}>{t('guest.add')}</Text>
                  <Text style={[typography.note, { color: colors.muted }]}>{t('guest.addNote')}</Text>
                </View>
              </Pressable>
            </CardRow>
          </View>
          {products.length > 0 && <ShelfNotice client={client} />}
          </>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  strong: { fontWeight: '700' },
  list: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingBottom: 44 },
  title: { paddingHorizontal: spacing.lg, paddingTop: 4, marginBottom: spacing.md },
  person: { ...touchTarget, minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.sm },
  name: { ...typography.heading },
  warning: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  adding: { marginTop: spacing.lg },
  add: { ...touchTarget, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.sm },
  plus: { width: 52, alignItems: 'center' },
  dimmed: { opacity: 0.6 },
});
