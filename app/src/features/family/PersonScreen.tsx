import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { Avatar, displayName } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { ConditionImage } from '../../components/ConditionImage';
import { Icon } from '../../components/Icon';
import { RoundButton, Screen } from '../../components/Screen';
import { t, type TrKey } from '../../i18n';
import { editPerson, PERSON_COLORS, PersonError, removePerson } from '../../state/people';
import { useSession } from '../../state/session';
import { fixed, spacing, touchTarget, typography, useTheme } from '../../theme';
import { untilText } from '../guest/guestCode';
import { conditionNames } from '../results/resultsModel';

interface PersonScreenProps {
  id: string;
  onBack: () => void;
  onConditions: () => void;
  onCard: () => void;
  onList: () => void;
  onVisit: () => void;
}

export function PersonScreen({ id, onBack, onConditions, onCard, onList, onVisit }: PersonScreenProps) {
  const { people, catalog, conditionNames: remembered } = useSession();
  const { colors } = useTheme();
  const person = people.find((item) => item.id === id);
  const [name, setName] = useState(person?.name ?? '');
  const [error, setError] = useState<TrKey | null>(null);
  const working = useRef(false);

  if (!person) {
    return <Screen onBack={onBack}><Text style={[typography.body, { color: colors.text }]}>{t('person.missing')}</Text></Screen>;
  }
  const names = conditionNames(person.conditions, catalog, remembered);
  const typed = name.trim();
  const renamed = typed !== '' && typed !== person.name;

  async function change(action: () => Promise<unknown>) {
    if (working.current) return false;
    working.current = true;
    setError(null);
    try {
      await action();
      return true;
    } catch (reason) {
      setError(reason instanceof PersonError ? `person.${reason.reason}` : 'who.saveError');
      return false;
    } finally {
      working.current = false;
    }
  }

  const saveName = () => change(() => editPerson(id, { name: typed }));

  function confirmRemove(shown: string) {
    Alert.alert(t('person.removeTitle', { name: shown }), t('person.removeBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.deleteConfirm'), style: 'destructive', onPress: () => void change(() => removePerson(id)).then((done) => { if (done) onBack(); }) },
    ]);
  }

  return (
    <Screen
      background={colors.canvas}
      onBack={onBack}
      right={people.length > 1 && <RoundButton icon="trash" label={t('person.remove')} onPress={() => confirmRemove(displayName(person))} />}
    >
      <View style={styles.head}>
        <Avatar person={person} size={92} />
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.center, { color: colors.text }]}>{displayName(person)}</Text>
      </View>
      {person.conditions.length > 0 && (
        <View style={styles.tiles}>
          {([['person', 'person.card', onCard], ['share', 'person.list', onList]] as const).map(([icon, key, onPress]) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={t(key)}
              accessibilityHint={t(`${key}Note`)}
              onPress={onPress}
              style={({ pressed }) => [styles.tile, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
            >
              <Icon name={icon} color={colors.accent} />
              <Text style={[typography.heading, { color: colors.text }]}>{t(key)}</Text>
              <Text style={[typography.note, { color: colors.muted }]}>{t(`${key}Note`)}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {person.conditions.length > 0 && !person.guest && (
        <Pressable accessibilityRole="button" accessibilityLabel={t('visit.open')} accessibilityHint={t('visit.openNote')} onPress={onVisit}
          style={({ pressed }) => [styles.conditions, styles.visit, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
        >
          <View style={styles.row}>
            <View style={styles.fill}>
              <Text style={[typography.heading, { color: colors.text }]}>{t('visit.open')}</Text>
              <Text style={[typography.note, { color: colors.muted }]}>{t('visit.openNote')}</Text>
            </View>
            <Icon name="forward" size={18} color={colors.text} />
          </View>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        disabled={Boolean(person.guest)}
        accessibilityLabel={t('person.conditions')}
        accessibilityValue={{ text: names.join(', ') || t('family.noCondition') }}
        onPress={onConditions}
        style={({ pressed }) => [styles.conditions, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
      >
        <View style={styles.row}>
          <Text style={[typography.heading, styles.fill, { color: colors.text }]}>{t('person.conditions')}</Text>
          {!person.guest && <Icon name="pencil" color={colors.text} />}
        </View>
        {names.length === 0 && <Text style={[typography.body, { color: colors.muted }]}>{t('family.noCondition')}</Text>}
        {person.conditions.map((condition, index) => (
          <View key={condition} style={styles.row}>
            <ConditionImage conditionId={condition} size={40} />
            <Text maxFontSizeMultiplier={2} style={[typography.body, styles.fill, { color: colors.text }]}>{names[index]}</Text>
          </View>
        ))}
      </Pressable>
      {person.guest ? (
        <Text style={[typography.body, styles.label, { color: colors.text }]}>
          {t('guest.about', { until: untilText(person.guest.until), date: new Date(person.guest.sharedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }) })}
        </Text>
      ) : (
      <>
      <Text style={[typography.body, styles.label, { color: colors.text }]}>{t('person.name')}</Text>
      <TextInput
        accessibilityLabel={t('person.name')}
        accessibilityHint={t('who.nameNote')}
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={16}
        placeholder={t('who.selfShort')}
        placeholderTextColor={colors.muted}
        returnKeyType="done"
        onSubmitEditing={() => { if (renamed) void saveName(); }}
        value={name}
        onChangeText={(value) => { setName(value); setError(null); }}
        style={[typography.button, styles.input, { color: colors.text, backgroundColor: colors.paper }]}
      />
      {renamed && <Button variant="pill" align="start" label={t('person.saveName')} onPress={() => void saveName()} />}
      </>
      )}
      {error && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.note, styles.strong, { color: colors.danger }]}>{t(error)}</Text>}
      <Text style={[typography.body, styles.label, { color: colors.text }]}>{t('person.color')}</Text>
      <View accessibilityRole="radiogroup" style={styles.colors}>
        {PERSON_COLORS.map((color, index) => (
          <Pressable
            key={color}
            accessibilityRole="radio"
            accessibilityLabel={t(`person.color.${index as 0 | 1 | 2 | 3}`)}
            accessibilityState={{ checked: person.color === color }}
            onPress={() => void change(() => editPerson(id, { color }))}
            style={[styles.color, { backgroundColor: color, borderColor: person.color === color ? colors.text : colors.canvas }]}
          >
            {person.color === color && <Icon name="check" size={22} color={fixed.ink} />}
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: 'center' },
  strong: { fontWeight: '700' },
  dimmed: { opacity: 0.6 },
  head: { alignItems: 'center', gap: spacing.xs, marginBottom: spacing.lg },
  conditions: { ...touchTarget, borderRadius: 20, padding: spacing.md, gap: spacing.sm },
  visit: { marginBottom: spacing.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: spacing.sm },
  tile: { ...touchTarget, flexGrow: 1, flexBasis: 150, minHeight: 112, borderRadius: 20, padding: spacing.md, gap: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { fontWeight: '700', marginTop: spacing.lg, marginBottom: 6 },
  input: { ...touchTarget, minHeight: 54, borderRadius: 14, paddingHorizontal: spacing.md, marginBottom: spacing.xs, fontWeight: '500' },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  color: { ...touchTarget, width: 52, height: 52, borderRadius: 26, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
});
