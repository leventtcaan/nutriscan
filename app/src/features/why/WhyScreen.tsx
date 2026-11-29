import { useState, type ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import type { Outcome } from '../../api/types';
import { Button } from '../../components/Button';
import { OutcomeBadge } from '../../components/OutcomeBadge';
import { t } from '../../i18n';
import { displaySentence } from '../../i18n/displayText';
import { useSession } from '../../state/session';
import { spacing, typography, useTheme } from '../../theme';
import { addNutrientLabel } from '../review/reviewModel';
import { viewFromWhy } from './whyModel';

interface WhyScreenProps {
  conditionId: string;
  onBack: () => void;
  onEditNutrient?: (field: string) => void;
  client?: ApiClient;
}

export function WhyScreen({ conditionId, onBack, onEditNutrient, client = api }: WhyScreenProps) {
  const { analysis, catalog } = useSession();
  const { colors } = useTheme();
  const [researchOpen, setResearchOpen] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const view = viewFromWhy(analysis, conditionId, catalog);

  const body = [typography.body, { color: colors.text }];
  const muted = [typography.note, { color: colors.mutedText }];
  const heading = [typography.heading, { color: colors.text }];
  const chip = [styles.chip, { backgroundColor: colors.note.background }];

  function section(title: string, children: ReactNode) {
    return (
      <View style={styles.section}>
        <Text accessibilityRole="header" style={heading}>{title}</Text>
        {children}
      </View>
    );
  }

  function ownOutcome(outcome: Outcome) {
    return t('why.otherCheckOutcome', { outcome: t(`outcome.${outcome}`) });
  }

  function openSource(url: string) {
    setLinkError(false);
    void Linking.openURL(url).catch(() => setLinkError(true));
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

    const reasons = view.reasons.map((reason) => <Text key={reason} style={body}>{displaySentence(reason)}</Text>);
    const { missingNutrition } = view;
    const editLabel = missingNutrition && addNutrientLabel(missingNutrition.action.field);

    return (
      <>
        {(client.testRules || client.recordedExample) && (
          <Text style={[styles.band, { color: colors.note.text, backgroundColor: colors.note.background }]}>
            {t(client.testRules ? 'results.testRules' : 'results.recordedExample')}
          </Text>
        )}
        <View accessible accessibilityRole="header" accessibilityLabel={view.accessibilityLabel} style={styles.header}>
          <Text style={[typography.title, { color: colors.text }]}>{view.name}</Text>
          <OutcomeBadge outcome={view.outcome} />
        </View>
        {view.summary && <Text style={body}>{displaySentence(view.summary)}</Text>}
        {reasons.length > 0 && section(t(view.otherReasons.length > 0 ? 'why.decidingReasons' : 'why.reasons'), reasons)}
        {missingNutrition && (
          <View style={styles.item}>
            <Text style={body}>{missingNutrition.text}</Text>
            {editLabel && onEditNutrient && (
              <Button label={editLabel} onPress={() => onEditNutrient(missingNutrition.action.field)} secondary />
            )}
          </View>
        )}
        {view.otherReasons.length > 0 && section(t('why.otherChecks'), view.otherReasons.map(({ text, outcome }) => (
          <View key={JSON.stringify([outcome, text])} style={styles.item}>
            <Text style={muted} accessibilityLabel={ownOutcome(outcome)}>{ownOutcome(outcome)}</Text>
            <Text style={muted}>{displaySentence(text)}</Text>
          </View>
        )))}
        {(view.matched.length > 0 || view.unknown.length > 0) && section(t('why.matched'), (
          <>
            <View style={styles.chips}>
              {view.matched.map((mention) => (
                <View key={mention.id} style={chip}>
                  <Text style={body}>{mention.text}</Text>
                  {mention.concept && <Text style={muted}>{t('why.concept', { concept: mention.concept })}</Text>}
                  {mention.allergenGroup && <Text style={muted}>{t('why.allergenGroup', { group: mention.allergenGroup })}</Text>}
                </View>
              ))}
            </View>
            {view.unknown.length > 0 && (
              <>
                <Text accessibilityRole="header" style={muted}>{t('why.unknown')}</Text>
                <View style={styles.chips}>
                  {view.unknown.map((text) => <Text key={text} style={[body, chip]}>{text}</Text>)}
                </View>
              </>
            )}
          </>
        ))}
        {view.sources.length > 0 && section(t('why.sources'), view.sources.map(({ title, section: passage, rules, teamDecision, url }, index) => (
          <View key={index} style={styles.item}>
            {url
              ? <Button label={title} accessibilityRole="link" variant="text" onPress={() => openSource(url)} />
              : <Text style={body}>{title}</Text>}
            {passage && <Text style={muted}>{passage}</Text>}
            {rules.map(({ id, version }, ruleIndex) => (
              <Text key={ruleIndex} style={muted}>
                {[
                  id && t('why.ruleId', { id }),
                  t('why.ruleVersion', { version: version ?? t('common.unknown') }),
                  t('why.independentReview'),
                ].filter(Boolean).join(t('results.summarySeparator'))}
              </Text>
            ))}
            {teamDecision && <Text style={[muted, chip, styles.tag]}>{t('why.teamDecision')}</Text>}
          </View>
        )))}
        {view.hasUncertainty && <Text style={body}>{t('why.engineSource')}</Text>}
        {section(t('why.coverage'), <Text style={body}>{view.coverageNote}</Text>)}
        {view.research.length > 0 && section(t('why.research'), (
          <>
            <Text style={muted}>{t('why.researchNote')}</Text>
            <Button
              label={t(researchOpen ? 'why.researchHide' : 'why.researchToggle')}
              expanded={researchOpen}
              variant="text"
              fullWidth
              onPress={() => setResearchOpen(!researchOpen)}
            />
            {researchOpen && view.research.map(({ source, relation, version, url }, index) => (
              <View key={index} style={styles.item}>
                <Text style={body}>{[source, relation, version].filter(Boolean).join(t('results.summarySeparator'))}</Text>
                {url && <Button label={t('why.openSource')} variant="text" onPress={() => openSource(url)} />}
              </View>
            ))}
          </>
        ))}
        {linkError && <Text accessibilityLiveRegion="polite" style={muted}>{t('why.sourceOpenError')}</Text>}
      </>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      {renderContent()}
      <Text style={[muted, styles.disclaimer, { borderColor: colors.border }]}>{t('disclaimer')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    gap: spacing.lg,
  },
  header: { gap: spacing.xs },
  section: { gap: spacing.xs },
  item: { gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { gap: 4, borderRadius: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  tag: { alignSelf: 'flex-start' },
  band: { ...typography.note, borderRadius: spacing.xs, padding: spacing.sm },
  disclaimer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
});
