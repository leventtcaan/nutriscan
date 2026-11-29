import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { ScreenPane } from '../../components/ScreenPane';
import { t } from '../../i18n';
import { useLocalPreferences } from '../../state/localPreferences';
import { spacing, typography, useReducedMotion, useTheme } from '../../theme';

export function PreferencesStartup() {
  const { status, retry } = useLocalPreferences();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const loading = status === 'loading';
  const message = t(loading ? 'information.loading' : 'information.readError');

  return (
    <ScreenPane top>
      <Text accessibilityRole="header" style={[typography.title, { color: colors.text }]}>{t('app.title')}</Text>
      <Text accessibilityLiveRegion="polite" style={[typography.body, { color: colors.text }]}>{message}</Text>
      {loading ? (
        <ActivityIndicator accessibilityRole="progressbar" color={colors.button} animating={!reduceMotion} hidesWhenStopped={false} />
      ) : (
        <Button label={t('common.retry')} onPress={retry} />
      )}
    </ScreenPane>
  );
}

export function InformationScreen({ firstVisit = false }: { firstVisit?: boolean }) {
  const { colors } = useTheme();
  const { accept } = useLocalPreferences();
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function acknowledge() {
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
    <ScreenPane>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={[typography.title, { color: colors.text }]}>{t('app.title')}</Text>
        <Text style={[typography.body, { color: colors.mutedText }]}>{t('information.subtitle')}</Text>
      </View>
      <View>
        {(['information.rules', 'information.uncertainty', 'information.disclaimer'] as const).map((key) => (
          <Text key={key} style={[typography.body, styles.item, { color: colors.text, borderColor: colors.border }]}>
            {t(key)}
          </Text>
        ))}
      </View>
      {error && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.errorText }]}>{t('information.saveError')}</Text>}
      {firstVisit && <Button label={t('information.accept')} disabled={busy} fullWidth onPress={() => void acknowledge()} />}
    </ScreenPane>
  );
}

const styles = StyleSheet.create({
  intro: { gap: 4 },
  item: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm },
});
