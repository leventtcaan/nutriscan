import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../../components/Text';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { useLocalPreferences } from '../../state/localPreferences';
import { fixed, spacing, typography, useInsets, useReducedMotion, useTheme } from '../../theme';
import { FamilyScene, ScanScene, WordScene } from './welcomeScenes';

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

const pages = [
  { title: 'welcome.title1', body: 'welcome.body1', Scene: ScanScene },
  { title: 'welcome.title2', body: 'welcome.body2', Scene: FamilyScene },
  { title: 'welcome.title3', body: 'welcome.body3', Scene: WordScene },
] as const;

/** Three pages, one sentence each, before the first question. Swiped or stepped through, and skippable at any point. */
export function WelcomeScreen({ onDone }: { onDone?: () => void }) {
  const preferences = useLocalPreferences();
  // Shown again from the settings, there is nothing left to accept.
  const accept = async () => (onDone ? onDone() : preferences.accept());
  const insets = useInsets();
  const reduceMotion = useReducedMotion();
  const { width, height, fontScale } = useWindowDimensions();
  const pager = useRef<ScrollView>(null);
  const working = useRef(false);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const last = page === pages.length - 1;
  // Large text needs the room more than the picture does.
  const sceneHeight = Math.round((height - insets.top - insets.bottom) * (fontScale > 1.3 ? 0.36 : 0.52));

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

  function show(next: number) {
    pager.current?.scrollTo({ x: next * width, animated: !reduceMotion });
    setPage(next);
  }

  return (
    <View style={[styles.fill, { backgroundColor: fixed.brand, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
      <StatusBar style="light" />
      <View style={styles.top}>
        {!last && <Button variant="text" onBrand label={t('welcome.skip')} disabled={busy} onPress={() => void start()} />}
      </View>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={styles.fill}
        onMomentumScrollEnd={({ nativeEvent }) => setPage(Math.min(pages.length - 1, Math.max(0, Math.round(nativeEvent.contentOffset.x / width))))}
      >
        {pages.map(({ title, body, Scene }, index) => (
          <ScrollView
            key={title}
            accessibilityElementsHidden={index !== page}
            importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}
            style={{ width }}
            contentContainerStyle={styles.page}
          >
            <View style={[styles.scene, { height: fontScale > 1.3 && index > 0 ? undefined : sceneHeight }]}>
              <Scene width={Math.min(width, 640) - 2 * spacing.lg} height={sceneHeight} active={index === page} />
            </View>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[typography.display, styles.white]}>{t(title)}</Text>
            <Text style={[typography.body, styles.soft]}>{t(body)}</Text>
          </ScrollView>
        ))}
      </ScrollView>
      <View style={styles.actions}>
        <View accessible accessibilityLabel={t('welcome.page', { page: page + 1, count: pages.length })} style={styles.dots}>
          {pages.map(({ title }, index) => <View key={title} style={[styles.dot, index === page && styles.dotOn]} />)}
        </View>
        {error && <Text accessibilityLiveRegion="polite" style={[typography.note, styles.center, styles.white]}>{t('welcome.saveError')}</Text>}
        <Button onBrand label={t(last ? 'welcome.start' : 'common.continue')} disabled={busy} onPress={() => { if (last) void start(); else show(page + 1); }} />
        <Text style={[typography.note, styles.center, styles.soft]}>{t('information.disclaimer')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  startup: { alignItems: 'center', gap: spacing.lg, paddingTop: 120 },
  center: { textAlign: 'center' },
  white: { color: fixed.white },
  soft: { color: fixed.onBrandMuted },
  top: { minHeight: 52, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: spacing.lg },
  page: { flexGrow: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  scene: { marginBottom: spacing.sm },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF59' },
  dotOn: { width: 26, backgroundColor: fixed.white },
  actions: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
});
