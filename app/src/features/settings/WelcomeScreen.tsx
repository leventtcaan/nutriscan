import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../../components/Text';
import { Button } from '../../components/Button';
import { PhotoStage, type Mark } from '../../components/PhotoStage';
import { Screen } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { t } from '../../i18n';
import { useLocalPreferences } from '../../state/localPreferences';
import { fixed, spacing, typography, useInsets, useReducedMotion, useTheme } from '../../theme';

export function PreferencesStartup() {
  const { status, retry, resolvePrevious } = useLocalPreferences();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const loading = status === 'loading';

  if (status === 'previous') {
    return (
      <Screen bar={false} footer={(
        <>
          <Button label={t('startup.keepPrevious')} onPress={() => void resolvePrevious(true)} />
          <Button label={t('startup.deletePrevious')} variant="text" onPress={() => void resolvePrevious(false)} />
        </>
      )}>
        <View style={styles.startup}>
          <Text accessibilityRole="header" style={[typography.title, styles.center, { color: colors.text }]}>
            {t('startup.previousTitle')}
          </Text>
          <Text style={[typography.body, styles.center, { color: colors.muted }]}>{t('startup.previousBody')}</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen footer={!loading && <Button label={t('common.retry')} onPress={retry} />}>
      <View style={styles.startup}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, { color: colors.text }]}>{t('app.title')}</Text>
        {loading
          ? <ActivityIndicator accessibilityLabel={t('startup.loading')} accessibilityRole="progressbar" color={colors.accent} animating={!reduceMotion} hidesWhenStopped={false} />
          : <Text accessibilityLiveRegion="polite" style={[typography.body, styles.center, { color: colors.text }]}>{t('startup.readError')}</Text>}
      </View>
    </Screen>
  );
}

// The example pack of the prototype. Its boxes were measured on this picture.
const source = require('../../../assets/photos/biscuit.jpg');
const photo = { uri: 'welcome', width: 1024, height: 2216 };
const box = (x: number, y: number, width: number, height: number) => ({
  x: x / photo.width, y: y / photo.height, width: width / photo.width, height: height / photo.height,
});
const marks: Mark[] = [
  { box: box(394, 584, 232, 58), outcome: 'NOT_SUITABLE', tag: t('mark.colyak') },
  { box: box(344, 750, 64, 52), outcome: 'CAUTION', tag: t('mark.laktoz_intoleransi') },
];
const focus = [box(196, 584, 656, 222)];

export function WelcomeScreen() {
  const { colors } = useTheme();
  const { accept } = useLocalPreferences();
  const insets = useInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const sheetHeight = Math.round(Math.min(height * 0.72, (356 + insets.bottom) * Math.max(1, fontScale)));

  async function start() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(false);
    try {
      await accept();
    } catch {
      setError(true);
      setBusy(false);
      working.current = false;
    }
  }

  return (
    <View style={[styles.fill, { backgroundColor: fixed.night }]}>
      <StatusBar style="light" />
      <PhotoStage
        photo={photo}
        source={source}
        width={width}
        height={height - sheetHeight + 28}
        top={insets.top}
        bottom={28}
        focus={focus}
        marks={marks}
        lineHeight={400}
        accessibilityLabel={t('welcome.photo')}
      />
      <Sheet height={sheetHeight}>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, { color: colors.text }]}>{t('welcome.title')}</Text>
          <Text style={[typography.body, { color: colors.muted }]}>{t('welcome.body')}</Text>
          <View style={styles.actions}>
            {error && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.danger }]}>{t('welcome.saveError')}</Text>}
            <Button label={t('welcome.start')} disabled={busy} onPress={() => void start()} />
            <Text style={[typography.note, styles.center, { color: colors.muted }]}>{t('information.disclaimer')}</Text>
          </View>
        </ScrollView>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  startup: { alignItems: 'center', gap: spacing.lg, paddingTop: 120 },
  center: { textAlign: 'center' },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: spacing.sm, gap: spacing.sm },
  actions: { gap: spacing.sm },
});
