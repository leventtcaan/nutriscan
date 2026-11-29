import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Button } from '../../components/Button';
import { OutcomeBadge } from '../../components/OutcomeBadge';
import { t } from '../../i18n';
import { displaySentence } from '../../i18n/displayText';
import { getSession, updateSession } from '../../state/session';
import { spacing, touchTarget, typography, useReducedMotion, useTheme } from '../../theme';
import { addNutrientLabel, buildAnalysisRequest } from '../review/reviewModel';
import type { ResultAction } from './outcomeExplanation';
import { type ResultCard, type ResultsView, viewFromAnalysis, viewFromAnalysisError } from './resultsModel';

type Destination = { screen: 'review'; focusField?: string } | { screen: 'profile' } | { screen: 'new' }
  | { screen: 'why'; conditionId: string };

interface ResultsScreenProps {
  client?: ApiClient;
  onNavigate: (to: Destination) => void;
}

export function ResultsScreen({ client = api, onNavigate }: ResultsScreenProps) {
  const [view, setView] = useState<ResultsView>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [productOpen, setProductOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    let active = true;
    setView({ status: 'loading' });
    setWaiting(false);
    setProductOpen(false);
    setGroupOpen(false);
    updateSession({ analysis: null });
    const waitingTimer = setTimeout(() => {
      if (active) {
        setWaiting(true);
      }
    }, 2000);

    async function analyze() {
      try {
        const { draft, selected, catalog } = getSession();
        const response = await client.createAnalysis(buildAnalysisRequest(draft, selected));
        if (active) {
          const next = viewFromAnalysis(response, catalog, selected, draft.ingredientsText);
          updateSession({ analysis: next.status === 'content' ? response : null });
          setView(next);
        }
      } catch (error) {
        if (active) {
          // analysis was already cleared when this request started, so nothing stale is left for "Neden?".
          setView(viewFromAnalysisError(error));
        }
      } finally {
        clearTimeout(waitingTimer);
      }
    }

    void analyze();
    return () => {
      active = false;
      clearTimeout(waitingTimer);
    };
  }, [client, attempt]);

  const retryAfter = view.status === 'error' ? view.retryAfterSeconds : undefined;
  useEffect(() => {
    if (retryAfter === undefined) {
      setCooldown(0);
      return undefined;
    }
    setCooldown(retryAfter);
    const timer = setInterval(() => {
      setCooldown((current) => {
        if (current <= 1) {
          clearInterval(timer);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAfter, view]);

  useEffect(() => {
    if (view.status === 'error') {
      AccessibilityInfo.announceForAccessibility(view.message);
    } else if (view.status === 'empty') {
      AccessibilityInfo.announceForAccessibility(t('results.empty'));
    }
  }, [view]);

  const body = [styles.body, { color: colors.text }];
  const muted = [styles.body, { color: colors.mutedText }];
  const heading = [styles.heading, { color: colors.text }];

  function backToReview() {
    const focusField = view.status === 'error' ? view.focusField : undefined;
    onNavigate(focusField ? { screen: 'review', focusField } : { screen: 'review' });
  }

  function openWhy(card: ResultCard) {
    onNavigate({ screen: 'why', conditionId: card.conditionId });
  }

  function renderAction(action: ResultAction | null) {
    if (action?.kind === 'fix_text') {
      return (
        <Button
          label={t('results.fixText')}
          onPress={() => onNavigate({ screen: 'review', focusField: 'ingredients_text' })}
          secondary
        />
      );
    }

    if (action?.kind === 'add_nutrient') {
      const label = addNutrientLabel(action.field);
      return label && (
        <Button
          label={label}
          onPress={() => onNavigate({ screen: 'review', focusField: action.field })}
          secondary
        />
      );
    }
    return null;
  }

  function renderCard(card: ResultCard) {
    const reason = displaySentence(card.line.text);
    const missing = card.missingNutrition?.text;
    const action = renderAction(card.missingNutrition?.action ?? card.line.action);
    const announcement = [`${card.accessibilityLabel}.`, reason, missing, card.scopeNote].filter(Boolean).join(' ');
    return (
      <View key={card.conditionId} style={[styles.panel, { borderColor: colors.border }]}>
        <Pressable
          testID="result-card"
          accessibilityRole="button"
          accessibilityLabel={announcement}
          accessibilityHint={t('results.whyHint')}
          onPress={() => openWhy(card)}
          style={({ pressed }) => [
            styles.cardBody,
            { backgroundColor: pressed ? colors.note.background : colors.surface },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={heading}>{card.name}</Text>
            <OutcomeBadge outcome={card.outcome} />
          </View>
          <Text style={body}>{reason}</Text>
          {missing && <Text style={body}>{missing}</Text>}
          {card.scopeNote && <Text style={[typography.note, { color: colors.mutedText }]}>{card.scopeNote}</Text>}
          <Text style={[typography.note, styles.why, { color: colors.button }]}>{t('results.why')}</Text>
        </Pressable>
        {action && <View style={[styles.cardAction, { backgroundColor: colors.surface }]}>{action}</View>}
      </View>
    );
  }

  function renderGroup(cards: ResultCard[], noRules: boolean) {
    const [first] = cards;
    return (
      <View testID="combined-result-card" style={[styles.panel, styles.group, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Text accessibilityRole="header" style={heading}>{t('results.combinedTitle')}</Text>
        <OutcomeBadge outcome={first.outcome} />
        <Text style={body}>
          {noRules ? t('results.combinedNoRules', { count: cards.length }) : displaySentence(first.line.text)}
        </Text>
        {renderAction(first.line.action)}
        <Button label={t('results.why')} expanded={groupOpen} variant="text" onPress={() => setGroupOpen(!groupOpen)} />
        {groupOpen && cards.map((card) => (
          <Button
            key={card.conditionId}
            label={card.name}
            accessibilityLabel={t('results.whyLabel', { name: card.name })}
            variant="text"
            onPress={() => openWhy(card)}
            fullWidth
          />
        ))}
      </View>
    );
  }

  function renderProduct(ingredients: string) {
    if (!ingredients) return <Text style={muted}>{t('results.contextUnavailable')}</Text>;
    const characters = Array.from(ingredients.replace(/\s+/g, ' '));
    const preview = characters.slice(0, 60).join('') + (characters.length > 60 ? '…' : '');
    return (
      <View style={styles.product}>
        <Text style={[muted, styles.productPreview]} numberOfLines={productOpen ? undefined : 1}>
          {productOpen ? ingredients : preview}
        </Text>
        <Button
          label={t(productOpen ? 'results.hideProductText' : 'results.productText')}
          variant="text"
          expanded={productOpen}
          onPress={() => setProductOpen(!productOpen)}
        />
      </View>
    );
  }

  function renderResults() {
    if (view.status === 'loading') {
      const label = t('results.loading');
      return (
        <>
          <View style={styles.loading}>
            <ActivityIndicator
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={label}
              animating={!reduceMotion}
              hidesWhenStopped={false}
              color={colors.text}
            />
            <Text aria-hidden style={[muted, styles.loadingLabel]}>{label}</Text>
          </View>
          {waiting && <Text accessibilityLiveRegion="polite" style={muted}>{t('results.waiting')}</Text>}
          <Button label={t('results.cancel')} variant="text" onPress={backToReview} />
        </>
      );
    }

    if (view.status === 'empty' || view.status === 'error') {
      const message = view.status === 'empty' ? t('results.empty') : view.message;
      const action = view.status === 'empty' ? 'review' : view.action;
      return (
        <>
          <Text accessibilityLiveRegion="polite" style={body}>{message}</Text>
          {action === 'retry' && (
            <Button
              label={cooldown > 0 ? t('results.retryIn', { seconds: cooldown }) : t('common.retry')}
              disabled={cooldown > 0}
              onPress={() => setAttempt((current) => current + 1)}
            />
          )}
          {action === 'profile' ? (
            <Button label={t('results.backToProfile')} onPress={() => onNavigate({ screen: 'profile' })} />
          ) : (
            <Button label={t('results.backToReview')} onPress={backToReview} secondary={action === 'retry'} />
          )}
        </>
      );
    }

    return (
      <>
        {renderProduct(view.ingredients)}
        <Text style={[typography.note, styles.summary, { backgroundColor: colors.note.background, color: colors.note.text }]}>
          {view.summary.map(({ outcome, count }) => t('results.summaryItem', { count, label: t(`outcome.${outcome}`) }))
            .join(t('results.summarySeparator'))}
        </Text>
        {client.testRules && (
          <Text style={[styles.body, styles.example, { color: colors.note.text, backgroundColor: colors.note.background }]}>
            {t('results.testRules')}
          </Text>
        )}
        {client.recordedExample && (
          <Text style={[styles.body, styles.example, { color: colors.note.text, backgroundColor: colors.note.background }]}>
            {t('results.recordedExample')}
          </Text>
        )}
        {view.sharedCause ? renderGroup(view.cards, view.sharedCause === 'no_rules') : view.cards.map(renderCard)}
        {view.explanation !== null && (
          <View style={styles.explanation}>
            <Text accessibilityRole="header" style={heading}>{t('results.explanationTitle')}</Text>
            <Text style={body}>{view.explanation}</Text>
          </View>
        )}
        <View style={[styles.footer, { borderColor: colors.border }]}>
          <Text style={muted}>{t('disclaimer')}</Text>
          <Text style={muted}>{t('settings.privacy')}</Text>
        </View>
        <Button label={t('results.newLabel')} onPress={() => onNavigate({ screen: 'new' })} fullWidth />
      </>
    );
  }

  return (
    <ScrollView style={[styles.screen, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      {renderResults()}
      {view.status !== 'content' && <Text style={[typography.note, { color: colors.mutedText }]}>{t('disclaimer')}</Text>}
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
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  loadingLabel: { flexShrink: 1 },
  product: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md },
  productPreview: { flexShrink: 1, maxWidth: '100%' },
  summary: { padding: spacing.sm, borderRadius: spacing.xs },
  panel: { borderWidth: 1, borderRadius: spacing.sm, overflow: 'hidden' },
  cardBody: { ...touchTarget, gap: spacing.xs, padding: spacing.md },
  cardAction: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  group: { gap: spacing.xs, padding: spacing.md },
  why: { alignSelf: 'flex-end' },
  cardHeader: { gap: spacing.xs },
  explanation: { gap: spacing.xs },
  example: { ...typography.note, borderRadius: spacing.xs, padding: spacing.sm },
  footer: { gap: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
});
