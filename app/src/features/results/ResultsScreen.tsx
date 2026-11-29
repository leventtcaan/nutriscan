import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Button } from '../../components/Button';
import { OutcomeBadge } from '../../components/OutcomeBadge';
import { t } from '../../i18n';
import { getSession, updateSession } from '../../state/session';
import { spacing, typography, useReducedMotion, useTheme } from '../../theme';
import { buildAnalysisRequest } from '../review/reviewModel';
import { type ResultsView, viewFromAnalysis, viewFromAnalysisError } from './resultsModel';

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
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    let active = true;
    setView({ status: 'loading' });
    setWaiting(false);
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
          updateSession({ analysis: response });
          setView(viewFromAnalysis(response, catalog, selected));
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
    onNavigate({ screen: 'review' });
  }

  function fixText() {
    onNavigate({ screen: 'review', focusField: 'ingredients_text' });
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
        {view.showUnknownBanner && (
          <View style={[styles.panel, { backgroundColor: colors.note.background, borderColor: colors.border }]}>
            <Text style={[styles.body, { color: colors.note.text }]}>{t('results.unknownBanner')}</Text>
            <Button label={t('results.fixText')} onPress={fixText} secondary />
          </View>
        )}
        {view.cards.map((card) => (
          <Pressable
            key={card.conditionId}
            testID="result-card"
            accessibilityLabel={card.accessibilityLabel}
            accessible={false}
            onPress={() => onNavigate({ screen: 'why', conditionId: card.conditionId })}
            style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <View accessible accessibilityRole="header" style={styles.cardHeader}>
              <Text style={heading}>{card.name}</Text>
              <OutcomeBadge outcome={card.outcome} />
            </View>
            {card.summary !== null && <Text style={body}>{card.summary}</Text>}
            <Text style={muted}>{card.coverageNote}</Text>
            {card.missingInputs.length > 0 && (
              <>
                <Text style={body}>{t('results.missingInputs', { fields: card.missingInputs.join(', ') })}</Text>
                <Button
                  label={t('results.addNutrition')}
                  onPress={() => onNavigate({ screen: 'review', focusField: card.missingFields[0] })}
                  secondary
                />
              </>
            )}
            <Button
              label={t('results.why')}
              accessibilityLabel={t('results.whyLabel', { name: card.name })}
              onPress={() => onNavigate({ screen: 'why', conditionId: card.conditionId })}
              secondary
            />
          </Pressable>
        ))}
        {view.explanation !== null && (
          <View style={styles.explanation}>
            <Text accessibilityRole="header" style={heading}>{t('results.explanationTitle')}</Text>
            <Text style={body}>{view.explanation}</Text>
          </View>
        )}
        <Button label={t('results.newLabel')} onPress={() => onNavigate({ screen: 'new' })} />
      </>
    );
  }

  return (
    <ScrollView style={[styles.screen, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      {renderResults()}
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
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  loadingLabel: { flexShrink: 1 },
  panel: { gap: spacing.sm, borderWidth: 1, borderRadius: spacing.md, padding: spacing.md },
  cardHeader: { gap: spacing.xs },
  explanation: { gap: spacing.xs },
  example: { ...typography.note, borderRadius: spacing.xs, padding: spacing.sm },
  disclaimer: { ...typography.note, borderTopWidth: 1, paddingTop: spacing.md },
});
