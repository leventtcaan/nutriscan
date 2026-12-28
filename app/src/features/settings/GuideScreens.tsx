import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { sourceTitle } from '../why/whyModel';
import { SOURCES } from './sources';

/** The four answers in their order of weight, each with when it is given. */
export function OutcomeGuideScreen({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  return (
    <Screen title={t('guide.title')} onBack={onBack}>
      <Text style={[typography.body, { color: colors.muted }]}>{t('guide.body')}</Text>
      {(['NOT_SUITABLE', 'CAUTION', 'UNVERIFIED', 'NO_ISSUE_FOUND'] as const).map((outcome) => (
        <View key={outcome} style={[styles.row, { borderColor: colors.line }]}>
          <OutcomeIcon outcome={outcome} size={32} />
          <View style={styles.fill}>
            <Text accessibilityRole="header" style={[typography.section, { color: outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>{t(`outcome.${outcome}`)}</Text>
            <Text style={[typography.body, { color: colors.muted }]}>{t(`guide.${outcome}`)}</Text>
          </View>
        </View>
      ))}
    </Screen>
  );
}

/** Every document a rule cites, and where the product records come from. */
export function SourcesScreen({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const link = ([id, url]: readonly [string, string]) => (
    <Pressable
      key={id}
      accessibilityRole="link"
      accessibilityLabel={sourceTitle(id)}
      onPress={() => { setFailed(false); Linking.openURL(url).catch(() => setFailed(true)); }}
      style={({ pressed }) => [styles.row, styles.link, { borderColor: colors.line }, pressed && { opacity: 0.6 }]}
    >
      <Text maxFontSizeMultiplier={1.6} style={[typography.body, styles.fill, { color: colors.text }]}>{sourceTitle(id)}</Text>
      <Icon name="forward" size={18} color={colors.muted} />
    </Pressable>
  );
  return (
    <Screen title={t('sources.title')} onBack={onBack}>
      <Text style={[typography.body, { color: colors.muted }]}>{t('sources.body')}</Text>
      {SOURCES.rules.map(link)}
      <Text accessibilityRole="header" style={[typography.section, styles.head, { color: colors.text }]}>{t('sources.products')}</Text>
      <Text style={[typography.body, { color: colors.muted }]}>{t('sources.productsBody')}</Text>
      {SOURCES.products.map(link)}
      {failed && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.danger }]}>{t('sources.error')}</Text>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
  link: { ...touchTarget, minHeight: 60 },
  head: { marginTop: spacing.xl },
});
