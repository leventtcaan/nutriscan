import { memo, useCallback, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import type { ConditionInfo } from '../../api/types';
import { Button } from '../../components/Button';
import { ConditionImage } from '../../components/ConditionImage';
import { Icon } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { displayText } from '../../i18n/displayText';
import { spacing, touchTarget, typography, useReducedMotion, useTheme } from '../../theme';
import { conditionRuleNote, requiredNutritionNote, type ConditionsView, viewFromError, viewFromResponse } from './conditionsView';

interface ConditionListProps {
  title: string;
  client?: ApiClient;
  selectedIds: readonly string[];
  onToggle: (id: string) => void;
  onBack?: () => void;
  left?: ReactNode;
  onLoaded?: (conditions: ConditionInfo[]) => void;
  onAvailabilityChange?: (usable: boolean) => void;
  fallbackConditions?: readonly ConditionInfo[];
  footer?: ReactNode;
  selectionPending?: boolean;
}

interface ConditionTileProps {
  condition: ConditionInfo;
  checked: boolean;
  disabled: boolean;
  width: number;
  onToggle: (id: string) => void;
}

const ConditionTile = memo(function ConditionTile({ condition, checked, disabled, width, onToggle }: ConditionTileProps) {
  const { colors } = useTheme();
  const note = conditionRuleNote(condition);
  const name = displayText(condition.name_tr) ?? t('conditions.unknownName');
  const coverage = displayText(condition.coverage_note_tr) ?? t('coverage.hidden');
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={name}
      accessibilityHint={[coverage, requiredNutritionNote(condition), note].filter(Boolean).join(' ')}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onToggle(condition.condition_id)}
      style={({ pressed }) => [
        styles.tile, { width },
        { backgroundColor: checked ? colors.paper : colors.soft, borderColor: checked ? colors.accent : colors.soft },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.drawing}><ConditionImage conditionId={condition.condition_id} size={64} /></View>
      <View>
        <Text style={[typography.heading, { color: colors.text }]}>{name}</Text>
        {note && <Text style={[typography.note, { color: colors.muted }]}>{note}</Text>}
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.check, { borderColor: checked ? colors.accent : colors.control, backgroundColor: checked ? colors.accent : 'transparent' }]}
      >
        {checked && <Icon name="check" size={16} color={colors.onAccent} />}
      </View>
    </Pressable>
  );
});

export function ConditionListScreen({
  title,
  onBack,
  left,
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
  // Two columns leave no room for long names at the accessibility text sizes.
  const window = useWindowDimensions();
  const columns = window.fontScale > 1.4 ? 1 : 2;
  // Fixed, so an odd last tile keeps the size of the others.
  const tileWidth = (Math.min(window.width, 640) - 2 * spacing.lg - (columns - 1) * 10) / columns;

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
  const conditions = view.status === 'content' ? view.conditions : stale ? fallbackConditions ?? [] : [];
  const inactiveCount = conditions.filter(({ active_rules }) => active_rules === 0).length;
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

  const renderCondition = useCallback(({ item }: { item: ConditionInfo }) => (
    <ConditionTile
      condition={item}
      checked={selectedIds.includes(item.condition_id)}
      disabled={selectionPending}
      width={tileWidth}
      onToggle={onToggle}
    />
  ), [tileWidth, onToggle, selectedIds, selectionPending]);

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
          <Text aria-hidden style={[typography.body, styles.loadingLabel, { color: colors.muted }]}>
            {label}
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.feedback}>
        <Text accessibilityLiveRegion="polite" style={[typography.body, { color: colors.text }]}>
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
    <Screen title={undefined} left={left} onBack={onBack} footer={footer} scroll={false}>
      <FlatList
        key={columns}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? styles.columns : undefined}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={conditions}
        extraData={selectedIds}
        keyExtractor={(item) => item.condition_id}
        renderItem={renderCondition}
        ListHeaderComponent={(
          <View style={styles.intro}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, { color: colors.text }]}>{title}</Text>
            {stale && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.muted }]}>{t('profile.staleList')}</Text>}
            {inactiveCount > 0 && (
              <Text style={[typography.note, { color: colors.muted }]}>{t('conditions.noRulesSummary', { count: inactiveCount })}</Text>
            )}
          </View>
        )}
        ListEmptyComponent={renderFeedback()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  listContent: {
    width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.lg, gap: 10,
  },
  columns: { gap: 10 },
  intro: { gap: spacing.xs, marginBottom: 10 },
  tile: { ...touchTarget, minHeight: 126, borderRadius: 20, borderWidth: 2.5, padding: 12, justifyContent: 'space-between', gap: 6 },
  drawing: { alignItems: 'center' },
  check: { position: 'absolute', right: 10, top: 10, width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.97 }] },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  loadingLabel: { flexShrink: 1 },
  feedback: { gap: spacing.md },
});
