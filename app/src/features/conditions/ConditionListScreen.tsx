import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import type { ConditionInfo } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { spacing, typography, useReducedMotion, useTheme } from '../../theme';
import { conditionRuleNote, requiredNutritionNote, type ConditionsView, viewFromError, viewFromResponse } from './conditionsView';

interface ConditionListProps {
  client?: ApiClient;
  selectedIds?: readonly string[];
  onToggle?: (id: string) => void;
  onLoaded?: (conditions: ConditionInfo[]) => void;
  onAvailabilityChange?: (usable: boolean) => void;
  fallbackConditions?: readonly ConditionInfo[];
  footer?: ReactNode;
  selectionPending?: boolean;
}

export function ConditionListScreen({
  client = api,
  selectedIds,
  onToggle,
  onLoaded,
  onAvailabilityChange,
  fallbackConditions,
  footer,
  selectionPending = false,
}: ConditionListProps) {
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
          onLoaded?.(response.conditions);
          setView(viewFromResponse(response));
        }
      } catch (error) {
        if (active) {
          const offline = error instanceof ApiError && (error.kind === 'network' || error.kind === 'timeout');
          setView({ ...viewFromError(error), offline });
        }
      }
    }

    void loadConditions();
    return () => {
      active = false;
    };
  }, [client, attempt, onLoaded]);

  const stale = view.status === 'error' && view.offline && (fallbackConditions?.length ?? 0) > 0;
  const conditions = view.status === 'content' ? view.conditions : stale ? fallbackConditions : [];
  const usable = view.status === 'content' || Boolean(stale);

  useEffect(() => {
    onAvailabilityChange?.(usable);
  }, [usable, onAvailabilityChange]);

  // accessibilityLiveRegion is Android-only; announce error/empty feedback explicitly so VoiceOver users hear it too.
  useEffect(() => {
    if (view.status === 'error') {
      AccessibilityInfo.announceForAccessibility(stale ? t('profile.staleList') : view.message);
    } else if (view.status === 'empty') {
      AccessibilityInfo.announceForAccessibility(t('conditions.empty'));
    }
  }, [view, stale]);

  function renderCondition({ item }: { item: ConditionInfo }) {
    const note = conditionRuleNote(item);
    const required = requiredNutritionNote(item);

    const content = (
      <>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
          {item.name_tr}
        </Text>
        <Text style={[styles.body, { color: colors.mutedText }]}>{item.coverage_note_tr}</Text>
        {required !== null && <Text style={[styles.body, { color: colors.text }]}>{required}</Text>}
        {note !== null && (
          <Text style={[styles.note, { backgroundColor: colors.note.background, color: colors.note.text }]}>
            {note}
          </Text>
        )}
      </>
    );
    const card = [styles.card, { backgroundColor: colors.surface, borderColor: colors.border }];
    if (!onToggle) {
      return <View style={card}>{content}</View>;
    }

    const checked = selectedIds?.includes(item.condition_id) ?? false;
    return (
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={item.name_tr}
        accessibilityHint={[item.coverage_note_tr, note].filter(Boolean).join(' ')}
        accessibilityState={{ checked, disabled: selectionPending }}
        disabled={selectionPending}
        onPress={() => onToggle(item.condition_id)}
        style={({ pressed }) => [
          ...card,
          styles.checkboxRow,
          {
            borderColor: checked ? colors.button : colors.border,
            backgroundColor: pressed ? colors.note.background : colors.surface,
          },
        ]}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.checkbox,
            { backgroundColor: checked ? colors.button : colors.surface, borderColor: colors.controlBorder },
          ]}
        >
          {checked && <Text style={[styles.checkmark, { color: colors.buttonText }]}>{'✓'}</Text>}
        </View>
        <View style={styles.checkboxContent}>{content}</View>
      </Pressable>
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

    return (
      <View style={styles.feedback}>
        <Text accessibilityLiveRegion="polite" style={[styles.body, { color: colors.text }]}>
          {view.status === 'error' ? view.message : t('conditions.empty')}
        </Text>
        <Button
          label={t('common.retry')}
          onPress={() => setAttempt((current) => current + 1)}
        />
      </View>
    );
  }

  return (
    <FlatList
      style={[styles.list, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.listContent}
      data={conditions}
      keyExtractor={(item) => item.condition_id}
      renderItem={renderCondition}
      ListHeaderComponent={(
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
            {t(onToggle ? 'profile.title' : 'conditions.title')}
          </Text>
          <Text style={[styles.body, { color: colors.mutedText }]}>
            {t(onToggle ? 'profile.subtitle' : 'conditions.subtitle')}
          </Text>
          {stale && (
            <Text accessibilityLiveRegion="polite" style={[styles.note, {
              backgroundColor: colors.note.background,
              color: colors.note.text,
            }]}>
              {t('profile.staleList')}
            </Text>
          )}
        </View>
      )}
      ListEmptyComponent={renderFeedback()}
      ListFooterComponent={footer === undefined || footer === null ? undefined : <>{footer}</>}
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
  checkboxRow: { flexDirection: 'row', alignItems: 'flex-start', minHeight: 48, gap: spacing.sm },
  checkbox: {
    width: 24,
    height: 24,
    borderWidth: 1,
    borderRadius: spacing.xs / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmark: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
  checkboxContent: { flex: 1, gap: spacing.xs },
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
});
