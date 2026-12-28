import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { changeSettings, useSettings } from '../../state/settings';
import { useTrip } from '../../state/trip';
import { spacing, typography, useTheme } from '../../theme';

/** Asked once, when there is something to keep. Until it is answered nothing outlives the day. */
export function HistoryQuestion() {
  const { colors } = useTheme();
  const { history } = useSettings();
  const looked = useTrip().length > 0;
  if (history !== 'ask' || !looked) return null;
  return (
    <View testID="history-question" style={[styles.card, { backgroundColor: colors.paper }]}>
      <Text accessibilityRole="header" style={[typography.section, { color: colors.text }]}>{t('history.question')}</Text>
      <Text style={[typography.body, { color: colors.muted }]}>{t('history.questionBody')}</Text>
      <View style={styles.actions}>
        <Button variant="pill" label={t('history.keep')} onPress={() => changeSettings({ history: 'keep' })} />
        <Button variant="soft" label={t('history.night')} onPress={() => changeSettings({ history: 'night' })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.md, marginTop: spacing.md, borderRadius: 20, padding: spacing.md, gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
});
