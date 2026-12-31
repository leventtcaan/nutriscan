import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, ScrollView, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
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
  /** Set while this is a step of the first setup. */
  progress?: number;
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
/** The two questions a label is asked. Most people come for the first; the second is about an amount, not a word. */
const PRESENCE: readonly string[] = ['colyak', 'laktoz_intoleransi', 'sulfit_hassasiyeti'];
const AMOUNT: readonly string[] = ['diyabet', 'hipertansiyon', 'kronik_bobrek', 'fenilketonuri'];

const inOrder = (order: readonly string[]) => (a: ConditionChoice, b: ConditionChoice) => {
  const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return place(a.condition_id) - place(b.condition_id);
};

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

function SectionTitle({ title, note }: { title: string; note: string }) {
  const { colors } = useTheme();
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      <Text style={[typography.note, { color: colors.muted }]}>{note}</Text>
    </View>
  );
}

export function ConditionListScreen({
  title,
  progress,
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
  const panelTileWidth = (listWidth - 2 * PANEL_EDGE - (columns - 1) * 10) / columns;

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

  const [presence, amount, allergies] = useMemo(() => {
    const others = conditions.filter(({ condition_id }) => !isAllergy(condition_id));
    return [
      others.filter(({ condition_id }) => !AMOUNT.includes(condition_id)).sort(inOrder(PRESENCE)),
      others.filter(({ condition_id }) => AMOUNT.includes(condition_id)).sort(inOrder(AMOUNT)),
      conditions.filter(({ condition_id }) => isAllergy(condition_id)),
    ];
  }, [conditions]);
  const chosenAllergies = selectedIds.filter(isAllergy).length;
  // Open once something in it is chosen: a selection must never be out of sight.
  const allergiesOpen = opened || chosenAllergies > 0 || (presence.length + amount.length === 0 && allergies.length > 0);

  // The names, not only a number: someone looking for "peanut" has to see that this is where it is.
  const examples = allergies.slice(0, 3).map(({ condition_id, name_tr }) => shortConditionName(condition_id, displayText(name_tr) ?? ''))
    .map((name, index) => (index === 0 ? name : name.toLocaleLowerCase('tr-TR')));
  const allergiesHint = allergies.length > 3
    ? t('conditions.allergiesHint', { names: examples.join(', '), count: allergies.length - 3 })
    : examples.join(', ');

  const renderCondition = (item: ConditionChoice, compact = false, width = tileWidth) => (
    <ConditionTile
      key={item.condition_id}
      compact={compact}
      condition={item}
      checked={selectedIds.includes(item.condition_id)}
      disabled={selectionPending}
      width={width}
      onToggle={onToggle}
    />
  );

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
    <Screen progress={progress} left={left} onBack={onBack} backDisabled={backDisabled} footer={footer} scroll={false}>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, { color: colors.text }]}>{title}</Text>
        {stale && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.muted }]}>{staleMessage}</Text>}
        {inactiveCount > 0 && (
          <Text style={[typography.note, { color: colors.muted }]}>{t('conditions.noRulesSummary', { count: inactiveCount })}</Text>
        )}
        {conditions.length === 0 && renderFeedback()}
        {presence.length + allergies.length > 0 && (
          <View style={styles.section}>
            <SectionTitle title={t('conditions.presence')} note={t('conditions.presenceNote')} />
            <View style={styles.tiles}>
              {presence.slice(0, 1).map((item) => renderCondition(item))}
              {allergies.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('conditions.allergies')}
                  accessibilityHint={allergiesHint}
                  accessibilityState={{ expanded: allergiesOpen, disabled: chosenAllergies > 0 }}
                  onPress={() => setOpened(!opened)}
                  style={({ pressed }) => [
                    styles.tile, { width: tileWidth, backgroundColor: allergiesOpen ? colors.paper : colors.soft,
                      borderColor: allergiesOpen ? colors.accent : colors.soft }, pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.drawing}><ConditionImage conditionId="gida_alerjisi" size={64} /></View>
                  <View>
                    <Text style={[typography.heading, { color: colors.text }]}>{t('conditions.allergies')}</Text>
                    <Text style={[typography.note, { color: colors.muted }]}>
                      {chosenAllergies > 0 ? t('conditions.allergiesChosen', { count: chosenAllergies }) : allergiesHint}
                    </Text>
                  </View>
                  <View style={[styles.open, allergiesOpen && styles.turned]}><Icon name="forward" color={colors.text} /></View>
                </Pressable>
              )}
              {allergiesOpen && (
                <View testID="allergies" style={[styles.panel, { borderColor: colors.accent }]}>
                  <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('conditions.whichAllergy')}</Text>
                  <View style={styles.tiles}>{allergies.map((item) => renderCondition(item, true, panelTileWidth))}</View>
                </View>
              )}
              {presence.slice(1).map((item) => renderCondition(item))}
            </View>
          </View>
        )}
        {amount.length > 0 && (
          <View style={styles.section}>
            <SectionTitle title={t('conditions.amount')} note={t('conditions.amountNote')} />
            <View style={styles.tiles}>{amount.map((item) => renderCondition(item))}</View>
          </View>
        )}
        {stale && (
          <Button label={t('common.retry')} variant="text" align="start" disabled={selectionPending}
            onPress={() => setAttempt((current) => current + 1)} />
        )}
      </ScrollView>
    </Screen>
  );
}

/** Border and padding of the box around the allergies. */
const PANEL_EDGE = 12;

const styles = StyleSheet.create({
  list: { flex: 1 },
  listContent: {
    width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.lg, gap: spacing.xs,
  },
  section: { gap: 10, marginTop: spacing.md },
  sectionTitle: { fontSize: 22, lineHeight: 28, fontWeight: '800' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  panel: { width: '100%', borderWidth: 2, borderRadius: 20, padding: PANEL_EDGE - 2, gap: 10 },
  tile: { ...touchTarget, minHeight: 126, borderRadius: 20, borderWidth: 2.5, padding: 12, justifyContent: 'space-between', gap: 6 },
  compact: { minHeight: 72, justifyContent: 'center' },
  compactText: { paddingRight: 32 },
  open: { position: 'absolute', right: 8, top: 10 },
  turned: { transform: [{ rotate: '90deg' }] },
  drawing: { alignItems: 'center' },
  check: { position: 'absolute', right: 10, top: 10, width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.97 }] },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  loadingLabel: { flexShrink: 1 },
  feedback: { gap: spacing.md },
});
