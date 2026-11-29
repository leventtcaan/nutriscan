import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { ScreenPane } from '../../components/ScreenPane';
import { t } from '../../i18n';
import { useLocalPreferences } from '../../state/localPreferences';
import { spacing, typography, useTheme } from '../../theme';

export function SettingsScreen({ onProfile, onInformation }: { onProfile: () => void; onInformation: () => void }) {
  const { colors } = useTheme();
  const { erase } = useLocalPreferences();
  const working = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const body = [typography.body, { color: colors.text }];
  const note = [typography.note, { color: colors.mutedText }];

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

  return (
    <ScreenPane>
      <View style={styles.actions}>
        <Button label={t('settings.profile')} variant="text" onPress={onProfile} fullWidth disabled={busy} />
        <Button label={t('information.title')} variant="text" onPress={onInformation} fullWidth disabled={busy} />
      </View>
      <View style={[styles.section, { borderColor: colors.border }]}>
        <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('settings.privacyTitle')}</Text>
        <Text style={body}>{t('settings.privacy')}</Text>
        <Text style={note}>{t('settings.noServerRecord')}</Text>
      </View>
      <View style={[styles.section, { borderColor: colors.border }]}>
        <Button label={t('settings.delete')} secondary expanded={confirming} disabled={busy} onPress={() => setConfirming(true)} />
        {confirming && (
          <>
            <Text style={body}>{t('settings.deleteBody')}</Text>
            <View style={styles.actions}>
              <Button label={t('settings.deleteConfirm')} onPress={() => void clearLocalData()} disabled={busy} />
              <Button
                label={t('common.cancel')}
                variant="text"
                disabled={busy}
                onPress={() => { setConfirming(false); setError(false); }}
              />
            </View>
            {busy && <Text accessibilityLiveRegion="polite" style={note}>{t('settings.deleting')}</Text>}
            {error && <Text accessibilityLiveRegion="polite" style={[note, { color: colors.errorText }]}>{t('settings.deleteError')}</Text>}
          </>
        )}
      </View>
    </ScreenPane>
  );
}

const styles = StyleSheet.create({
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
});
