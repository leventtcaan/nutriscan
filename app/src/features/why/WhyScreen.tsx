import { StatusBar } from 'expo-status-bar';
import { useMemo, useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import type { Outcome } from '../../api/types';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { PhotoStage } from '../../components/PhotoStage';
import { RoundButton, Screen, TopBar } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { t } from '../../i18n';
import { displaySentence } from '../../i18n/displayText';
import { confirmReading, type NutritionField, pendingReading, useSession } from '../../state/session';
import { fixed, spacing, touchTarget, typography, useInsets, useTheme } from '../../theme';
import { unreadWords, WordHelp } from '../results/WordHelp';
import { ConfirmReading } from '../results/ConfirmReading';
import { ingredientsBoxes, nutrientRow, placeWords, resultWords } from '../results/marks';
import { locate, usePhotoLabel } from '../results/photo';
import { answerFor, resultConditionName, resultNotice, shortConditionName, sortResults } from '../results/resultsModel';
import { addNutrientLabel } from '../review/reviewModel';
import { viewFromWhy, type WhyMention } from './whyModel';

interface WhyScreenProps {
  conditionId: string;
  onBack: () => void;
  onSelect?: (conditionId: string) => void;
  onEditNutrient?: (field: string) => void;
  /** A confirmed reading changes the request; the result screen shows the new answer. */
  onConfirmed?: () => void;
  client?: ApiClient;
}

const noBoxes: never[] = [];

export function WhyScreen({ conditionId, onBack, onSelect, onEditNutrient, onConfirmed = onBack, client = api }: WhyScreenProps) {
  const session = useSession();
  const { analysis, catalog, selected, absent } = session;
  const { colors, isDark } = useTheme();
  const insets = useInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const [researchOpen, setResearchOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const photoLabel = usePhotoLabel();
  const view = viewFromWhy(analysis, conditionId, catalog);
  const field = view.status === 'content' ? view.neededField : null;

  const { marks, focus } = useMemo(() => {
    const result = analysis?.results.find((row) => row.condition_id === conditionId);
    if (!photoLabel || !analysis || !result) return { marks: noBoxes, focus: noBoxes };
    const words = resultWords(result, analysis.mentions);
    const place = (text: string) => locate(photoLabel, text);
    const first = words.map(({ raw }) => place(raw)).find((boxes) => boxes.length > 0);
    const row = field ? nutrientRow(photoLabel, field) : noBoxes;
    return { marks: placeWords(words, place), focus: first ?? (row.length > 0 ? row : ingredientsBoxes(photoLabel)) };
  }, [analysis, conditionId, field, photoLabel]);

  const body = [typography.body, { color: colors.text }];
  const muted = [typography.note, { color: colors.muted }];

  function openSource(url: string) {
    setLinkError(false);
    void Linking.openURL(url).catch(() => setLinkError(true));
  }

  if (view.status === 'missing') {
    return (
      <Screen onBack={onBack} footer={<Button label={t('why.back')} onPress={onBack} />}>
        <Text accessibilityLiveRegion="polite" style={body}>{t('why.missing')}</Text>
      </Screen>
    );
  }

  const { missingNutrition } = view;
  const reading = field ? pendingReading(field, session) : null;
  const editLabel = field && reading === null ? addNutrientLabel(field) : null;
  const tabs = sortResults(analysis ? answerFor(analysis, selected).results : [], selected);
  const names = new Map(catalog.map(({ condition_id, name_tr }) => [condition_id, name_tr]));

  function item(icon: 'document' | 'eye', title: string, children: ReactNode) {
    return (
      <View style={[styles.item, { borderColor: colors.line }]}>
        <Icon name={icon} color={colors.text} />
        <View style={styles.fill}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.45} style={[typography.heading, { color: colors.text }]}>{title}</Text>
          {children}
        </View>
      </View>
    );
  }

  function chain({ id, text, concept, allergenGroup }: WhyMention) {
    return (
      <View key={id} style={styles.chain}>
        {[text, concept, allergenGroup].filter((step): step is string => Boolean(step)).map((step, index) => (
          <View key={step} style={styles.step}>
            {index > 0 && <Icon name="forward" size={18} color={colors.muted} />}
            <Text style={[typography.label, styles.chip, { color: colors.text, backgroundColor: colors.soft }]}>{step}</Text>
          </View>
        ))}
      </View>
    );
  }

  function ownOutcome(outcome: Outcome) {
    return t('why.otherCheckOutcome', { outcome: t(`outcome.${outcome}`) });
  }

  const { pinned, disclaimer } = resultNotice(client, analysis);
  const ruleLines = view.sources.flatMap(({ rules, section, teamDecision }) => rules.map(({ id, version }) => [
    id && t('why.ruleId', { id }),
    t('why.ruleVersion', { version: version ?? t('common.unknown') }),
    teamDecision && t('why.teamDecision'),
    teamDecision && section,
    // On the test table the two reviewers are stand-ins, so the claim would not be true.
    !client.testRules && t('why.independentReview'),
  ].filter(Boolean).join(t('results.separator'))));

  const content = (
    <>
      {tabs.length > 1 && onSelect && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
          {tabs.map((result) => {
            const active = result.condition_id === conditionId;
            const name = resultConditionName(names.get(result.condition_id));
            return (
              <Pressable
                key={result.condition_id}
                accessibilityRole="tab"
                accessibilityLabel={`${name}, ${t(`outcome.${result.outcome}`)}`}
                accessibilityState={{ selected: active }}
                onPress={() => onSelect(result.condition_id)}
                style={[styles.tab, { backgroundColor: colors.soft, borderColor: active ? colors.text : colors.soft }]}
              >
                <OutcomeIcon outcome={result.outcome} size={18} />
                <Text style={[typography.note, styles.strong, { color: colors.text }]}>{shortConditionName(result.condition_id, name)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
        <View accessible accessibilityRole="header" accessibilityLabel={view.accessibilityLabel}>
          <Text style={[typography.body, styles.strong, { color: colors.muted }]}>{view.name}</Text>
          <View style={styles.verdict}>
            <OutcomeIcon outcome={view.outcome} size={32} />
            <Text maxFontSizeMultiplier={1.25} style={[typography.title, styles.shrink, { color: view.outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>
              {t(`outcome.${view.outcome}`)}
            </Text>
          </View>
        </View>
        {view.outcome === 'UNVERIFIED' && <Text style={[typography.body, styles.gap, { color: colors.muted }]}>{t('why.unverified')}</Text>}
        {[view.summary, ...view.reasons].filter((text): text is string => Boolean(text)).map((text) => (
          <Text key={text} style={[styles.reason, { color: colors.text }]}>{displaySentence(text)}</Text>
        ))}
        {view.limitNote && <Text style={[muted, styles.gap]}>{view.limitNote}</Text>}
        {missingNutrition && <Text style={[body, styles.gap]}>{missingNutrition.text}</Text>}
        {field && absent.has(field) && <Text style={[body, styles.gap]}>{t('results.absentNutrient')}</Text>}
        {field && reading !== null && session.label && (
          <ConfirmReading
            field={field}
            value={reading}
            basis={session.label.basis}
            onYes={() => (confirmReading(field as NutritionField) ? onConfirmed() : onEditNutrient?.(field))}
            onFix={() => onEditNutrient?.(field)}
          />
        )}
        {field && editLabel && onEditNutrient && (
          <View style={styles.gap}><Button variant="pill" align="start" label={editLabel} onPress={() => onEditNutrient(field)} /></View>
        )}
        {view.matched.length > 0 && <View style={styles.gap}>{view.matched.map(chain)}</View>}
        {view.unknown.length > 0 && (
          <View style={styles.gap}>
            <Text accessibilityRole="header" style={muted}>{t('why.unknown')}</Text>
            <View style={styles.chain}>
              {view.unknown.map((text) => (
                <Text key={text} style={[typography.label, styles.chip, { color: colors.text, backgroundColor: colors.soft }]}>{text}</Text>
              ))}
            </View>
          </View>
        )}
        {analysis && <WordHelp words={unreadWords({ ...analysis, results: analysis.results.filter((row) => row.condition_id === conditionId) })} client={client} />}
        {view.asking.length > 0 && (
          <View style={[styles.asking, { backgroundColor: colors.soft }]}>
            <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('ask.heading')}</Text>
            {view.asking.map((line) => <Text key={line} style={body}>{line}</Text>)}
          </View>
        )}
        <View style={styles.items}>
          {view.sources.map(({ title, section: passage, teamDecision, url }, index) => {
            // The section of a team decision is an internal reference; it stays in "Kural özeti".
            const section = teamDecision ? t('why.teamDecisionNote') : passage;
            return url ? (
            <Pressable
              key={index}
              accessibilityRole="link"
              accessibilityLabel={title}
              accessibilityHint={section ?? undefined}
              onPress={() => openSource(url)}
              style={({ pressed }) => [styles.item, touchTarget, { borderColor: colors.line }, pressed && styles.dimmed]}
            >
              <Icon name="document" color={colors.text} />
              <View style={styles.fill}>
                <Text maxFontSizeMultiplier={1.45} style={[typography.heading, { color: colors.text }]}>{title}</Text>
                {section && <Text style={muted}>{section}</Text>}
              </View>
              <Icon name="forward" size={18} color={colors.text} />
            </Pressable>
            ) : <View key={index}>{item('document', title, section && <Text style={muted}>{section}</Text>)}</View>;
          })}
          {linkError && <Text accessibilityLiveRegion="polite" style={muted}>{t('why.sourceOpenError')}</Text>}
          {item('eye', t('why.coverage'), <Text style={muted}>{view.coverageNote}</Text>)}
          {view.hasUncertainty && <Text style={[muted, styles.gap]}>{t('why.engineSource')}</Text>}
          {(view.fullReasons.length > 0 || ruleLines.length > 0 || view.otherReasons.length > 0) && (
            <View style={[styles.disclosure, { borderColor: colors.line }]}>
              <Button icon="forward" label={t('why.rules')} expanded={rulesOpen} variant="text" align="start" onPress={() => setRulesOpen(!rulesOpen)} />
              {rulesOpen && (
                <>
                  {view.fullReasons.map((text) => <Text key={text} style={[typography.body, styles.gap, { color: colors.text }]}>{displaySentence(text)}</Text>)}
                  {ruleLines.map((line) => <Text key={line} style={muted}>{line}</Text>)}
                  {view.otherReasons.length > 0 && (
                    <Text accessibilityRole="header" style={[typography.heading, styles.gap, { color: colors.text }]}>{t('why.otherChecks')}</Text>
                  )}
                  {view.otherReasons.map(({ text, outcome }) => (
                    <View key={JSON.stringify([outcome, text])} style={styles.gap}>
                      <Text style={muted}>{displaySentence(text)}</Text>
                      <Text style={muted}>{ownOutcome(outcome)}</Text>
                    </View>
                  ))}
                </>
              )}
            </View>
          )}
          {view.research.length > 0 && (
            <View style={[styles.disclosure, { borderColor: colors.line }]}>
              <Button
                icon="forward"
                label={t('why.research')}
                expanded={researchOpen}
                variant="text"
                align="start"
                onPress={() => setResearchOpen(!researchOpen)}
              />
              <Text style={muted}>{t('why.researchNote')}</Text>
              {researchOpen && view.research.map(({ source, relation, version, url }, index) => (
                <View key={index}>
                  <Text style={body}>{[source, relation, version].filter(Boolean).join(t('results.separator'))}</Text>
                  {url && <Button label={t('why.openSource')} variant="text" align="start" onPress={() => openSource(url)} />}
                </View>
              ))}
            </View>
          )}
        </View>
        {disclaimer && <Text style={[muted, styles.disclaimer, { borderColor: colors.line }]}>{disclaimer}</Text>}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
        {pinned && <Text maxFontSizeMultiplier={1.4} style={[muted, styles.center]}>{pinned}</Text>}
      </View>
    </>
  );
  const back = <RoundButton icon="back" label={t('common.back')} overPhoto={photoLabel !== null} onPress={onBack} />;

  if (photoLabel) {
    const photoHeight = Math.round(height * (fontScale > 1.3 ? 0.24 : 0.3)) + 28;
    return (
      <View style={[styles.fill, { backgroundColor: fixed.night }]}>
        <StatusBar style="light" />
        <PhotoStage
          photo={photoLabel.photo}
          width={width}
          height={photoHeight}
          top={insets.top}
          bottom={28}
          focus={focus}
          marks={marks}
          lineHeight={40}
          accessibilityLabel={t('results.photo')}
        />
        <View style={[styles.overPhoto, { top: insets.top + 4 }]}>{back}</View>
        <Sheet height={height - photoHeight + 28}>{content}</Sheet>
      </View>
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: colors.paper, paddingTop: insets.top }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <TopBar left={back} />
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  strong: { fontWeight: '700' },
  gap: { marginTop: spacing.sm },
  dimmed: { opacity: 0.6 },
  overPhoto: { position: 'absolute', left: 14 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: 6, paddingBottom: spacing.lg },
  tabs: { flexGrow: 0 },
  tabsContent: { gap: 6, paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: 10 },
  tab: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 22, borderWidth: 2, paddingHorizontal: 14 },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  center: { textAlign: 'center' },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  reason: { fontSize: 20, lineHeight: 27, marginTop: spacing.xs },
  chain: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, maxWidth: '100%' },
  chip: { fontSize: 19, lineHeight: 25, borderRadius: 12, overflow: 'hidden', paddingHorizontal: 13, paddingVertical: 8, flexShrink: 1 },
  asking: { gap: spacing.xs, borderRadius: 18, padding: spacing.md, marginTop: spacing.lg },
  items: { marginTop: spacing.lg },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1 },
  disclosure: { borderTopWidth: 1, paddingVertical: spacing.xs, marginTop: spacing.xs },
  disclaimer: { borderTopWidth: 1, paddingTop: spacing.md, marginTop: spacing.md },
});
