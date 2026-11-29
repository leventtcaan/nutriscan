import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Button } from '../../components/Button';
import { OutcomeBadge } from '../../components/OutcomeBadge';
import { t } from '../../i18n';
import { useSession } from '../../state/session';
import { spacing, typography, useTheme } from '../../theme';
import { viewFromWhy } from './whyModel';

interface WhyScreenProps {
  conditionId: string;
  onBack: () => void;
  /** Only read for its testRules flag: this screen sends no request. */
  client?: ApiClient;
}

export function WhyScreen({ conditionId, onBack, client = api }: WhyScreenProps) {
  const { analysis, catalog } = useSession();
  const { colors } = useTheme();
  const view = viewFromWhy(analysis, conditionId, catalog);

  const body = [styles.body, { color: colors.text }];
  const muted = [styles.body, { color: colors.mutedText }];
  const heading = [styles.heading, { color: colors.text }];

  function section(title: string, children: ReactNode) {
    return (
      <View style={styles.section}>
        <Text accessibilityRole="header" style={heading}>{title}</Text>
        {children}
      </View>
    );
  }

  function renderContent() {
    if (view.status === 'missing') {
      return (
        <>
          <Text accessibilityLiveRegion="polite" style={body}>{t('why.missing')}</Text>
          <Button label={t('why.back')} onPress={onBack} />
        </>
      );
    }

    const chip = [styles.chip, { backgroundColor: colors.surface, borderColor: colors.border }];

    return (
      <>
        {client.testRules && (
          <Text style={[styles.body, styles.band, { color: colors.note.text, backgroundColor: colors.note.background }]}>
            {t('results.testRules')}
          </Text>
        )}
        <View accessible accessibilityRole="header" accessibilityLabel={view.accessibilityLabel} style={styles.header}>
          <Text style={heading}>{view.name}</Text>
          <OutcomeBadge outcome={view.outcome} />
        </View>
        {view.reasons.length > 0 && section(t('why.reasons'), view.reasons.map((reason, index) => (
          <View
            key={`${reason.ruleId}-${index}`}
            style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[styles.body, styles.strong, { color: colors.text }]}>{reason.ruleId === null ? reason.label : `${reason.label} · ${reason.ruleId}`}</Text>
            {reason.detail !== null && <Text style={body}>{reason.detail}</Text>}
            {view.sources.length > 1 && <Text style={muted}>{reason.source}</Text>}
          </View>
        )))}
        {view.sources.length > 0 && section(t('why.sources'), view.sources.map((source) => (
          <View key={source.text} style={styles.item}>
            <Text style={body}>{source.text}</Text>
            {source.url !== null && <Text style={muted}>{source.url}</Text>}
          </View>
        )))}
        {view.matched.length > 0 && section(t('why.matched'), (
          <View style={styles.chips}>
            {view.matched.map((mention) => (
              <View key={mention.id} style={chip}>
                <Text style={body}>{mention.text}</Text>
                {mention.concept !== null && <Text style={muted}>{`→ ${mention.concept}`}</Text>}
                {mention.allergenGroup !== null && (
                  <Text style={muted}>{t('why.allergenGroup', { group: mention.allergenGroup })}</Text>
                )}
              </View>
            ))}
          </View>
        ))}
        {view.unknown.length > 0 && section(t('why.unknown'), (
          <View style={styles.chips}>
            {view.unknown.map((text, index) => (
              <View key={`${index}-${text}`} style={chip}>
                <Text style={body}>{text}</Text>
              </View>
            ))}
          </View>
        ))}
        {section(t('why.coverage'), (
          <>
            <Text style={body}>{view.coverageNote}</Text>
            {view.missingInputs.length > 0 && (
              <Text style={body}>{t('why.missingInputs', { fields: view.missingInputs.join(', ') })}</Text>
            )}
          </>
        ))}
        {view.research.length > 0 && section(t('why.research'), (
          <>
            <Text style={muted}>{t('why.researchNote')}</Text>
            {view.research.map((record, index) => (
              <View key={index} style={styles.item}>
                <Text style={body}>
                  {[record.source, record.relation, record.version].filter((part) => part).join(' · ')}
                </Text>
                {record.url !== null && <Text style={muted}>{record.url}</Text>}
              </View>
            ))}
          </>
        ))}
      </>
    );
  }

  return (
    <ScrollView style={[styles.screen, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      {renderContent()}
      <Text style={[styles.disclaimer, { color: colors.mutedText, borderColor: colors.border }]}>{t('disclaimer')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  heading: typography.heading,
  body: typography.body,
  strong: { fontWeight: '600' },
  header: { gap: spacing.xs },
  section: { gap: spacing.sm },
  panel: { gap: spacing.xs, borderWidth: 1, borderRadius: spacing.md, padding: spacing.md },
  item: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { gap: spacing.xs, borderWidth: 1, borderRadius: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  band: { ...typography.note, borderRadius: spacing.xs, padding: spacing.sm },
  disclaimer: { ...typography.note, borderTopWidth: 1, paddingTop: spacing.md },
});
