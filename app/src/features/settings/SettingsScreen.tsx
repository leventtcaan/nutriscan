import Constants from 'expo-constants';
import { type ReactNode, useRef, useState } from 'react';
import { Alert, Image, Linking, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../../components/Text';
import { Icon, type IconName } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { useLocalPreferences } from '../../state/localPreferences';
import { dropYesterday, getTrip } from '../../state/trip';
import { daysAgo } from '../history/history';
import { changeSettings, type Settings, useSettings } from '../../state/settings';
import { loadCatalogue, useCatalogue } from '../products/catalogueStore';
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <>
      <Text accessibilityRole="header" style={[typography.note, styles.section, { color: colors.muted }]}>{title}</Text>
      <View style={[styles.group, { backgroundColor: colors.paper }]}>{children}</View>
    </>
  );
}

function Toggle({ label, note, divided = false, value, onChange }: { label: string; note?: string; divided?: boolean; value: boolean; onChange: (value: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, divided && { borderTopWidth: 1, borderColor: colors.line }]}>
      <View style={styles.fill}>
        <Text style={[typography.button, { color: colors.text }]}>{label}</Text>
        {note && <Text maxFontSizeMultiplier={1.7} style={[typography.note, { color: colors.muted }]}>{note}</Text>}
      </View>
      <Switch style={styles.switch} accessibilityLabel={label} accessibilityHint={note} value={value} trackColor={{ true: colors.accent }} onValueChange={onChange} />
    </View>
  );
}

const THEMES: readonly Settings['theme'][] = ['system', 'light', 'dark'];

function ThemeChoice() {
  const { colors } = useTheme();
  const { theme } = useSettings();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('settings.look')} style={[styles.segments, { backgroundColor: colors.soft }]}>
      {THEMES.map((each) => {
        const selected = each === theme;
        return (
          <Pressable
            key={each}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={t(`settings.theme.${each}`)}
            onPress={() => changeSettings({ theme: each })}
            style={[styles.segment, selected && { backgroundColor: colors.accent }]}
          >
            <Text maxFontSizeMultiplier={1.3} style={[typography.body, styles.segmentText, { color: selected ? colors.onAccent : colors.text }]}>{t(`settings.theme.${each}`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

interface SettingsScreenProps {
  onBack: () => void;
  onGuide: () => void;
  onSources: () => void;
  onPrivacy: () => void;
  onTour: () => void;
  onAbout: () => void;
}

const version = Constants.expoConfig?.version;

export function SettingsScreen({ onBack, onGuide, onSources, onPrivacy, onTour, onAbout }: SettingsScreenProps) {
  const { colors } = useTheme();
  const settings = useSettings();
  const { history, readUnknown } = settings;
  const { erase } = useLocalPreferences();
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const { status, count, at } = useCatalogue();
  const catalogueNote = status === 'loading' ? t('settings.catalogueLoading') : status === 'error' ? t('settings.catalogueError')
    : at === null ? t('settings.catalogueEmpty')
      : t('settings.catalogueReady', { count: count.toLocaleString('tr-TR'), date: new Date(at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }) });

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

  const flag = (name: 'autoRead' | 'front' | 'light' | 'ring') => ({ value: settings[name], onChange: (value: boolean) => changeSettings({ [name]: value }) });

  function changeHistory(keep: boolean) {
    if (keep || getTrip().every(({ at, favourite }) => favourite || daysAgo(at) === 0)) {
      changeSettings({ history: keep ? 'keep' : 'night' });
      return;
    }
    // Switching it off takes away what is already there, so it is said first.
    Alert.alert(t('settings.historyTitle'), t('settings.historyBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.historyConfirm'), style: 'destructive', onPress: () => {
        changeSettings({ history: 'night' });
        dropYesterday();
      } },
    ]);
  }

  function confirmErase() {
    Alert.alert(t('settings.deleteTitle'), t('settings.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.deleteConfirm'), style: 'destructive', onPress: () => void clearLocalData() },
    ]);
  }

  return (
    <Screen onBack={onBack} backDisabled={busy} background={colors.canvas}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.largeTitle, { color: colors.text }]}>{t('settings.title')}</Text>
      <Section title={t('settings.look')}><ThemeChoice /></Section>
      <Section title={t('settings.camera')}>
        <Toggle {...flag('autoRead')} label={t('settings.autoRead')} note={t('settings.autoReadNote')} />
        <Toggle {...flag('front')} label={t('settings.front')} note={t('settings.frontNote')} divided />
        <Toggle
          label={t('settings.readUnknown')}
          note={t('settings.readUnknownNote')}
          divided
          // Not asked yet counts as on: names and words are looked up, and the first photo still asks.
          value={readUnknown !== 'off'}
          onChange={(value) => changeSettings({ readUnknown: value ? 'ask' : 'off' })}
        />
        <Toggle {...flag('light')} label={t('settings.light')} divided />
        <Row icon="camera" label={t('settings.phone')} note={t('settings.phoneNote')} divided disabled={busy} onPress={() => void Linking.openSettings()} />
      </Section>
      <Section title={t('section.history')}>
        <Toggle
          label={t('settings.history')}
          note={t(history === 'keep' ? 'settings.historyOn' : 'settings.historyOff')}
          value={history === 'keep'}
          onChange={changeHistory}
        />
      </Section>
      <Section title={t('settings.products')}>
        <Toggle {...flag('ring')} label={t('settings.ring')} note={t('settings.ringNote')} />
        <Row icon="retry" label={t('settings.catalogue')} note={catalogueNote} divided disabled={busy || status === 'loading'} onPress={() => void loadCatalogue({ force: true })} />
      </Section>
      <Section title={t('settings.help')}>
        <Row icon="eye" label={t('settings.guide')} note={t('settings.guideNote')} disabled={busy} onPress={onGuide} />
        <Row icon="notebook" label={t('settings.tour')} divided disabled={busy} onPress={onTour} />
        <Row icon="document" label={t('settings.sources')} note={t('settings.sourcesNote')} divided disabled={busy} onPress={onSources} />
      </Section>
      <Section title={t('settings.app')}>
        <Row icon="cloud-off" label={t('settings.privacy')} note={t('settings.privacyNote')} disabled={busy} onPress={onPrivacy} />
        <Row icon="scan" label={t('settings.about')} note={version && t('settings.version', { version })} divided disabled={busy} onPress={onAbout} />
        <Row icon="trash" label={t('settings.delete')} danger divided disabled={busy} onPress={confirmErase} />
      </Section>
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
  section: { fontWeight: '600', marginTop: spacing.lg, marginBottom: 6 },
  segments: { flexDirection: 'row', borderRadius: 12, padding: 4, gap: 4, marginVertical: spacing.sm },
  segment: { ...touchTarget, flex: 1, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontWeight: '600' },
  group: { borderRadius: 16, paddingHorizontal: spacing.md, marginHorizontal: -4 },
  // React Native puts a switch at the top of its row unless told otherwise.
  switch: { alignSelf: 'center' },
  row: { ...touchTarget, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.xs },
  dimmed: { opacity: 0.6 },
  fact: { flexDirection: 'row', gap: 14, paddingVertical: 18, borderBottomWidth: 1 },
  factTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  about: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xl, paddingHorizontal: spacing.md },
  logo: { width: 96, height: 96, borderRadius: 22 },
  center: { textAlign: 'center' },
});
