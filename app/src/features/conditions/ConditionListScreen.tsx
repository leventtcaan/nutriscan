import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../../components/Text';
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
import { shortConditionName } from '../results/resultsModel';
import { bundledConditions } from './bundledConditions';
import { conditionRuleNote, requiredNutritionNote, type ConditionsView, viewFromError, viewFromResponse } from './conditionsView';

type ConditionChoice = ConditionInfo | (typeof bundledConditions)[number];

interface ConditionListProps {
  title: string;
  client?: ApiClient;
  selectedIds: readonly string[];
  onToggle: (id: string) => void;
  onBack?: () => void;
  backDisabled?: boolean;
  left?: ReactNode;
  onLoaded?: (conditions: ConditionInfo[]) => void;
  onAvailabilityChange?: (usable: boolean) => void;
  fallbackConditions?: readonly ConditionChoice[];
  footer?: ReactNode;
  selectionPending?: boolean;
}

/** Twelve of the nineteen conditions; the service names them all this way. An unknown one stays in the main group. */
const isAllergy = (id: string) => id.endsWith('_alerjisi');
const priorities: readonly string[] = [
  'laktoz_intoleransi', 'sulfit_hassasiyeti', 'diyabet', 'hipertansiyon', 'kronik_bobrek', 'fenilketonuri',
];

function priority(id: string) {
  const index = priorities.indexOf(id);
  return index === -1 ? priorities.length : index;
}

interface ConditionTileProps {
  condition: ConditionChoice;
  checked: boolean;
  disabled: boolean;
  width: number;
  /** Without the drawing, for a long group. */
  compact?: boolean;
  onToggle: (id: string) => void;
}

const ConditionTile = memo(function ConditionTile({ condition, checked, disabled, width, compact = false, onToggle }: ConditionTileProps) {
  const { colors } = useTheme();
  const knownRules = 'active_rules' in condition ? condition : null;
  const note = knownRules && conditionRuleNote(knownRules);
  const name = displayText(condition.name_tr) ?? t('conditions.unknownName');
  const coverage = knownRules && (displayText(knownRules.coverage_note_tr) ?? t('coverage.hidden'));
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={name}
      accessibilityHint={[coverage, knownRules && requiredNutritionNote(knownRules), note].filter(Boolean).join(' ') || undefined}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onToggle(condition.condition_id)}
      style={({ pressed }) => [
        styles.tile, compact && styles.compact, { width },
        { backgroundColor: checked ? colors.paper : colors.soft, borderColor: checked ? colors.accent : colors.soft },
        pressed && styles.pressed,
      ]}
    >
      {!compact && <View style={styles.drawing}><ConditionImage conditionId={condition.condition_id} size={64} /></View>}
      <View style={compact && styles.compactText}>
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
  backDisabled,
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
  const [opened, setOpened] = useState(false);
  // Two columns leave no room for long names at the accessibility text sizes.
  const window = useWindowDimensions();
  const columns = window.fontScale > 1.4 ? 1 : 2;
  // Fixed, so an odd last tile keeps the size of the others.
  const listWidth = Math.min(window.width, 640) - 2 * spacing.lg;
  const tileWidth = (listWidth - (columns - 1) * 10) / columns;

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
          const offline = error instanceof ApiError
            && (error.kind === 'network' || error.kind === 'timeout' || (error.status ?? 0) >= 500);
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
  const staleMessage = t(fallbackConditions === bundledConditions ? 'profile.bundledList' : 'profile.staleList');
  const conditions = useMemo(
    () => (view.status === 'content' ? view.conditions : stale ? [...fallbackConditions ?? []] : []),
    [fallbackConditions, stale, view],
  );
  const inactiveCount = conditions.filter((condition) => 'active_rules' in condition && condition.active_rules === 0).length;
  const usable = view.status === 'content' || Boolean(stale);

  useEffect(() => {
    onAvailabilityChange?.(usable);
  }, [usable, onAvailabilityChange]);

  // accessibilityLiveRegion is Android-only; announce error/empty feedback explicitly so VoiceOver users hear it too.
  useEffect(() => {
    if (view.status === 'error') {
      AccessibilityInfo.announceForAccessibility(stale ? staleMessage : view.message);
    } else if (view.status === 'empty') {
      AccessibilityInfo.announceForAccessibility(t('conditions.empty'));
    }
  }, [view, stale, staleMessage]);

  const [coeliac, main, allergies] = useMemo(() => [
    conditions.find(({ condition_id }) => condition_id === 'colyak'),
    conditions.filter(({ condition_id }) => condition_id !== 'colyak' && !isAllergy(condition_id))
      .sort((a, b) => priority(a.condition_id) - priority(b.condition_id)),
    conditions.filter(({ condition_id }) => isAllergy(condition_id)),
  ], [conditions]);
  const chosenAllergies = selectedIds.filter(isAllergy).length;
  // Open once something in it is chosen: a selection must never be out of sight.
  const allergiesOpen = opened || chosenAllergies > 0 || (!coeliac && main.length === 0);

  // The names, not only a number: someone looking for "peanut" has to see that this is where it is.
  const examples = allergies.slice(0, 3).map(({ condition_id, name_tr }) => shortConditionName(condition_id, displayText(name_tr) ?? ''));
  const allergiesHint = allergies.length > 3
    ? t('conditions.allergiesHint', { names: examples.join(', '), count: allergies.length - 3 })
    : examples.join(', ');

  const renderCondition = useCallback(({ item }: { item: ConditionChoice }) => (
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
    <Screen title={undefined} left={left} onBack={onBack} backDisabled={backDisabled} footer={footer} scroll={false}>
      <FlatList
        key={columns}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? styles.columns : undefined}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={main}
        extraData={selectedIds}
        keyExtractor={(item) => item.condition_id}
        renderItem={renderCondition}
        ListHeaderComponent={(
          <View style={styles.intro}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, { color: colors.text }]}>{title}</Text>
            {stale && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.muted }]}>{staleMessage}</Text>}
            {inactiveCount > 0 && (
              <Text style={[typography.note, { color: colors.muted }]}>{t('conditions.noRulesSummary', { count: inactiveCount })}</Text>
            )}
            {coeliac && (
              <ConditionTile
                condition={coeliac}
                checked={selectedIds.includes(coeliac.condition_id)}
                disabled={selectionPending}
                width={listWidth}
                onToggle={onToggle}
              />
            )}
            {allergies.length > 0 ? (
              <View style={styles.group}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('conditions.allergies')}
                  accessibilityHint={allergiesHint}
                  accessibilityState={{ expanded: allergiesOpen, disabled: chosenAllergies > 0 }}
                  onPress={() => setOpened(!opened)}
                  style={({ pressed }) => [styles.groupHead, pressed && styles.pressed]}
                >
                  <View style={styles.groupText}>
                    <Text style={[styles.groupTitle, { color: colors.text }]}>{t('conditions.allergies')}</Text>
                    <Text style={[typography.note, { color: colors.muted }]}>{allergiesHint}</Text>
                  </View>
                  <View style={allergiesOpen && styles.turned}><Icon name="forward" color={colors.text} /></View>
                </Pressable>
                {allergiesOpen && (
                  <View style={styles.groupItems}>
                    {allergies.map((item) => (
                      <ConditionTile
                        key={item.condition_id}
                        compact
                        condition={item}
                        checked={selectedIds.includes(item.condition_id)}
                        disabled={selectionPending}
                        width={tileWidth}
                        onToggle={onToggle}
                      />
                    ))}
                  </View>
                )}
              </View>
            ) : null}
            {stale && (
              <Button label={t('common.retry')} variant="text" align="start" disabled={selectionPending}
                onPress={() => setAttempt((current) => current + 1)} />
            )}
          </View>
        )}
        ListEmptyComponent={conditions.length > 0 ? undefined : renderFeedback()}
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
  intro: { gap: spacing.sm, marginBottom: 10 },
  tile: { ...touchTarget, minHeight: 126, borderRadius: 20, borderWidth: 2.5, padding: 12, justifyContent: 'space-between', gap: 6 },
  compact: { minHeight: 72, justifyContent: 'center' },
  compactText: { paddingRight: 32 },
  group: { marginTop: spacing.sm, gap: 10 },
  groupHead: { ...touchTarget, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  groupText: { flex: 1 },
  groupTitle: { fontSize: 22, lineHeight: 28, fontWeight: '800' },
  groupItems: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  turned: { transform: [{ rotate: '90deg' }] },
  drawing: { alignItems: 'center' },
  check: { position: 'absolute', right: 10, top: 10, width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.97 }] },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  loadingLabel: { flexShrink: 1 },
  feedback: { gap: spacing.md },
});
