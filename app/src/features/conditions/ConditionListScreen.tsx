import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import type { ConditionInfo } from '../../api/types';
import { t } from '../../i18n';
import { spacing, typography, useReducedMotion, useTheme } from '../../theme';
import { conditionRuleNote, type ConditionsView, viewFromError, viewFromResponse } from './conditionsView';

export function ConditionListScreen({ client = api }: { client?: ApiClient }) {
  const [view, setView] = useState<ConditionsView>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    let active = true;
    setView({ status: 'loading' });

    async function loadConditions() {
      try {
        const response = await client.listConditions();
        if (active) {
          setView(viewFromResponse(response));
        }
      } catch (error) {
        if (active) {
          setView(viewFromError(error));
        }
      }
    }

    void loadConditions();
    return () => {
      active = false;
    };
  }, [client, attempt]);

  // accessibilityLiveRegion is Android-only; announce error/empty feedback explicitly so VoiceOver users hear it too.
  useEffect(() => {
    if (view.status === 'error') {
      AccessibilityInfo.announceForAccessibility(view.message);
    } else if (view.status === 'empty') {
      AccessibilityInfo.announceForAccessibility(t('conditions.empty'));
    }
  }, [view]);

  function renderCondition({ item }: { item: ConditionInfo }) {
    const note = conditionRuleNote(item);

    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
          {item.name_tr}
        </Text>
        <Text style={[styles.body, { color: colors.mutedText }]}>{item.coverage_note_tr}</Text>
        {note !== null && (
          <Text style={[styles.note, { backgroundColor: colors.note.background, color: colors.note.text }]}>
            {note}
          </Text>
        )}
      </View>
    );
  }

  function renderFeedback() {
    if (view.status === 'content') {
      return undefined;
    }

    if (view.status === 'loading') {
      const label = t('conditions.loading');
      return (
        <View style={styles.loading}>
          <ActivityIndicator
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={label}
            animating={!reduceMotion}
            hidesWhenStopped={false}
            color={colors.text}
          />
          <Text aria-hidden style={[styles.body, styles.loadingLabel, { color: colors.mutedText }]}>
            {label}
          </Text>
        </View>
      );
    }

    const retry = t('common.retry');
    return (
      <View style={styles.feedback}>
        <Text accessibilityLiveRegion="polite" style={[styles.body, { color: colors.text }]}>
          {view.status === 'error' ? view.message : t('conditions.empty')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={retry}
          onPress={() => setAttempt((current) => current + 1)}
          style={({ pressed }) => [
            styles.retry,
            { backgroundColor: pressed ? colors.buttonPressed : colors.button },
          ]}
        >
          <Text style={[styles.buttonText, { color: colors.buttonText }]}>{retry}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <FlatList
      style={[styles.list, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.listContent}
      data={view.status === 'content' ? view.conditions : []}
      keyExtractor={(item) => item.condition_id}
      renderItem={renderCondition}
      ListHeaderComponent={(
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
            {t('conditions.title')}
          </Text>
          <Text style={[styles.body, { color: colors.mutedText }]}>{t('conditions.subtitle')}</Text>
        </View>
      )}
      ListEmptyComponent={renderFeedback()}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
  listContent: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  intro: {
    gap: spacing.xs,
    marginBottom: spacing.lg,
  },
  title: typography.title,
  heading: typography.heading,
  body: typography.body,
  card: {
    borderWidth: 1,
    borderRadius: spacing.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  note: {
    ...typography.note,
    borderRadius: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginTop: spacing.xs,
  },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingLabel: {
    flexShrink: 1,
  },
  feedback: {
    gap: spacing.md,
  },
  retry: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 48,
    maxWidth: '100%',
    borderRadius: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  buttonText: {
    ...typography.button,
    textAlign: 'center',
  },
});
