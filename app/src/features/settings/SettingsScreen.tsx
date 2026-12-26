import { useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { useLocalPreferences } from '../../state/localPreferences';
import { useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { shortConditionName } from '../results/resultsModel';

interface RowProps {
  icon: IconName;
  label: string;
  detail?: string;
  danger?: boolean;
  divided?: boolean;
  disabled: boolean;
  onPress: () => void;
}

function Row({ icon, label, detail, danger = false, divided = false, disabled, onPress }: RowProps) {
  const { colors } = useTheme();
  const color = danger ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={detail}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, divided && { borderTopWidth: 1, borderColor: colors.line }, pressed && styles.dimmed]}
    >
      <Icon name={icon} color={color} />
      <View style={styles.fill}>
        <Text style={[typography.button, { color }]}>{label}</Text>
        {detail && <Text style={[typography.note, { color: colors.muted }]}>{detail}</Text>}
      </View>
      {!danger && <Icon name="forward" size={18} color={color} />}
    </Pressable>
  );
}

interface SettingsScreenProps {
  onBack: () => void;
  onPerson: () => void;
  onConditions: () => void;
  onPrivacy: () => void;
  onAbout: () => void;
}

export function SettingsScreen({ onBack, onPerson, onConditions, onPrivacy, onAbout }: SettingsScreenProps) {
  const { colors } = useTheme();
  const { erase } = useLocalPreferences();
  const { personName, selected, catalog } = useSession();
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const group = [styles.group, { backgroundColor: colors.soft }];
  const names = new Map(catalog.map(({ condition_id, name_tr }) => [condition_id, name_tr]));

  async function clearLocalData() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(false);
    try {
      await erase();
    } catch {
      setError(true);
      setBusy(false);
      working.current = false;
    }
  }

  function confirmErase() {
    Alert.alert(t('settings.deleteTitle'), t('settings.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.deleteConfirm'), style: 'destructive', onPress: () => void clearLocalData() },
    ]);
  }

  return (
    <Screen title={t('settings.title')} onBack={onBack} backDisabled={busy}>
      <View style={group}>
        <Row icon="person" label={t('settings.person')} detail={personName ?? t('who.self')} disabled={busy} onPress={onPerson} />
        <Row
          icon="eye"
          label={t('settings.conditions')}
          detail={selected.map((id) => shortConditionName(id, names.get(id) ?? t('conditions.unknownName'))).join(', ')}
          divided
          disabled={busy}
          onPress={onConditions}
        />
      </View>
      <View style={group}>
        <Row icon="cloud-off" label={t('settings.privacy')} disabled={busy} onPress={onPrivacy} />
        <Row icon="document" label={t('settings.about')} divided disabled={busy} onPress={onAbout} />
      </View>
      <View style={group}>
        <Row icon="trash" label={t('settings.delete')} danger disabled={busy} onPress={confirmErase} />
      </View>
      {busy && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.muted }]}>{t('settings.deleting')}</Text>}
      {error && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.danger }]}>{t('settings.deleteError')}</Text>}
    </Screen>
  );
}

const facts = [
  ['person', 'privacy.stays'], ['cloud-off', 'privacy.sent'], ['trash', 'privacy.never'],
] as const;

export function PrivacyScreen({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  return (
    <Screen title={t('privacy.title')} onBack={onBack}>
      {facts.map(([icon, key]) => (
        <View key={key} style={[styles.fact, { borderColor: colors.line }]}>
          <Icon name={icon} size={30} color={colors.accent} />
          <View style={styles.fill}>
            <Text accessibilityRole="header" style={[styles.factTitle, { color: colors.text }]}>{t(key)}</Text>
            <Text style={[typography.body, { color: colors.muted }]}>{t(`${key}Body`)}</Text>
          </View>
        </View>
      ))}
    </Screen>
  );
}

export function AboutScreen({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  return (
    <Screen onBack={onBack}>
      <View style={styles.about}>
        <Image accessible={false} source={require('../../../assets/icon.png')} style={styles.logo} />
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.center, { color: colors.text }]}>{t('about.title')}</Text>
        <Text style={[typography.body, styles.center, { color: colors.muted }]}>{t('about.body')}</Text>
        <Text style={[typography.body, styles.center, { color: colors.muted }]}>{t('about.uncertainty')}</Text>
        <Text style={[typography.note, styles.center, { color: colors.muted }]}>{t('disclaimer')}</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  group: { borderRadius: 20, paddingHorizontal: spacing.md, marginTop: 14 },
  row: { ...touchTarget, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.xs },
  dimmed: { opacity: 0.6 },
  fact: { flexDirection: 'row', gap: 14, paddingVertical: 18, borderBottomWidth: 1 },
  factTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  about: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xl, paddingHorizontal: spacing.md },
  logo: { width: 96, height: 96, borderRadius: 22 },
  center: { textAlign: 'center' },
});
