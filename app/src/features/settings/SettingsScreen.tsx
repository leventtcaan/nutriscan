import Constants from 'expo-constants';
import { useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Icon, type IconName } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { useLocalPreferences } from '../../state/localPreferences';
import { spacing, touchTarget, typography, useTheme } from '../../theme';

interface RowProps {
  icon: IconName;
  label: string;
  note?: string;
  danger?: boolean;
  divided?: boolean;
  disabled: boolean;
  onPress: () => void;
}

function Row({ icon, label, note, danger = false, divided = false, disabled, onPress }: RowProps) {
  const { colors } = useTheme();
  const color = danger ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, note].filter(Boolean).join('. ')}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, divided && { borderTopWidth: 1, borderColor: colors.line }, pressed && styles.dimmed]}
    >
      <Icon name={icon} color={color} />
      <View style={styles.fill}>
        <Text style={[typography.button, { color }]}>{label}</Text>
        {note && <Text maxFontSizeMultiplier={1.7} style={[typography.note, { color: colors.muted }]}>{note}</Text>}
      </View>
      {!danger && <Icon name="forward" size={18} color={color} />}
    </Pressable>
  );
}

interface SettingsScreenProps {
  onSection: (section: Section) => void;
  onScan: () => void;
  onGuide: () => void;
  onSources: () => void;
  onPrivacy: () => void;
  onAbout: () => void;
}

const version = Constants.expoConfig?.version;

export function SettingsScreen({ onSection, onScan, onGuide, onSources, onPrivacy, onAbout }: SettingsScreenProps) {
  const { colors } = useTheme();
  const { erase } = useLocalPreferences();
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const group = [styles.group, { backgroundColor: colors.paper }];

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
    <Screen bar={false} background={colors.canvas} tabs={<BottomBar active="settings" disabled={busy} onSection={onSection} onScan={onScan} />}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.largeTitle, { color: colors.text }]}>{t('settings.title')}</Text>
      <View style={group}>
        <Row icon="eye" label={t('settings.guide')} note={t('settings.guideNote')} disabled={busy} onPress={onGuide} />
        <Row icon="document" label={t('settings.sources')} note={t('settings.sourcesNote')} divided disabled={busy} onPress={onSources} />
      </View>
      <View style={group}>
        <Row icon="cloud-off" label={t('settings.privacy')} note={t('settings.privacyNote')} disabled={busy} onPress={onPrivacy} />
        <Row icon="scan" label={t('settings.about')} note={version && t('settings.version', { version })} divided disabled={busy} onPress={onAbout} />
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
  group: { borderRadius: 16, paddingHorizontal: spacing.md, marginTop: spacing.md, marginHorizontal: -4 },
  row: { ...touchTarget, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.xs },
  dimmed: { opacity: 0.6 },
  fact: { flexDirection: 'row', gap: 14, paddingVertical: 18, borderBottomWidth: 1 },
  factTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  about: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xl, paddingHorizontal: spacing.md },
  logo: { width: 96, height: 96, borderRadius: 22 },
  center: { textAlign: 'center' },
});
