import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import type { Draft } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { capitalize, nutrientLabel } from '../review/reviewModel';
import { type Level, LIMITS, RING_FIELDS, RING_SOURCE, type RingField, ringValues } from './ring';
import { Ring } from './NutritionRing';

const LEVELS: readonly Level[] = ['low', 'medium', 'high'];
const nameOf = (field: RingField) => capitalize(nutrientLabel(field, true));
const grams = (value: number) => String(value).replace('.', ',');

interface NutritionCardProps {
  draft: Draft;
  /** `hidden`: the values stand alone, because somebody at home cannot have this. `off`: the user does not want the ring. */
  ring: 'shown' | 'hidden' | 'off';
  /** Values the user said are not on the label are not asked for again. */
  absent: ReadonlySet<string>;
  onAdd: (field: RingField) => void;
  /** On a grey page the card is white. */
  background?: string;
}

/** Fat, saturated fat, sugar and salt as the label gives them. */
export function NutritionCard({ draft, ring, absent, onAdd, background }: NutritionCardProps) {
  const { colors } = useTheme();
  const surface = background ?? colors.soft;
  const [explained, setExplained] = useState(false);
  const values = ringValues(draft);
  const missing = values.filter(({ amount, field }) => amount === null && !absent.has(field) && !(field === 'salt_g' && absent.has('sodium_g')));
  const none = values.every(({ amount }) => amount === null);
  const shown = ring === 'shown' && !none;
  const muted = [typography.note, { color: colors.muted }];
  // Without the ring a missing value changes nothing; one that decides an answer is asked for beside that answer.
  const add = ring === 'shown' && missing.length > 0 && (
    <Button variant="text" align="start" label={t('ring.add', { name: nameOf(missing[0].field) })} onPress={() => onAdd(missing[0].field)} />
  );

  if (none) {
    return !add ? null : (
      <View testID="nutrition" style={[styles.card, { backgroundColor: surface }]}>
        <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('ring.noneTitle')}</Text>
        <Text style={muted}>{t('ring.noneBody')}</Text>
        {add}
      </View>
    );
  }
  return (
    <View testID="nutrition" style={[styles.card, { backgroundColor: surface }]}>
      <View style={styles.head}>
        <View style={styles.fill}>
          <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t(shown ? 'ring.title' : 'ring.values')}</Text>
          <Text style={muted}>{t(draft.basis === 'per_100ml' ? 'facts.per100ml' : 'facts.per100g')}</Text>
        </View>
        {shown && <Ring values={values} size={64} background={surface} />}
      </View>
      {values.map(({ field, amount, level }) => (
        <View
          key={field}
          accessible
          accessibilityLabel={`${nameOf(field)}: ${amount === null ? t('ring.unread') : `${amount} g`}${shown && level ? `, ${t(`ring.${level}`)}` : ''}`}
          style={[styles.row, { borderColor: colors.line }]}
        >
          <Text maxFontSizeMultiplier={1.5} style={[typography.body, styles.fill, { color: colors.text }]}>{nameOf(field)}</Text>
          {shown && level && (
            <View style={styles.steps}>
              {LEVELS.map((step) => (
                <View key={step} style={[styles.step, { backgroundColor: step === level ? (level === 'low' ? colors.accent : colors.text) : colors.line }]} />
              ))}
            </View>
          )}
          <View style={styles.amount}>
            <Text maxFontSizeMultiplier={1.4} style={[typography.body, styles.bold, { color: amount === null ? colors.muted : colors.text }]}>{amount === null ? '–' : `${amount} g`}</Text>
            {(amount === null || (shown && level)) && <Text maxFontSizeMultiplier={1.4} style={muted}>{t(level ? `ring.${level}` : 'ring.unread')}</Text>}
          </View>
        </View>
      ))}
      {ring === 'hidden' && <Text style={muted}>{t('ring.hidden')}</Text>}
      {add}
      {shown && <Button variant="text" align="start" expanded={explained} label={t('ring.what')} onPress={() => setExplained(!explained)} />}
      {shown && explained && (
        <View testID="ring-help" style={styles.help}>
          <Text style={[typography.body, { color: colors.text }]}>{t('ring.help')}</Text>
          {RING_FIELDS.map((field) => {
            const [low, high] = LIMITS[draft.basis][field];
            return <Text key={field} style={muted}>{t('ring.limit', { name: nameOf(field), low: grams(low), high: grams(high) })}</Text>;
          })}
          <Text style={muted}>{t('ring.helpNote')}</Text>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(RING_SOURCE)} style={styles.link}>
            <Text style={[typography.note, styles.underline, { color: colors.muted }]}>{t('ring.source')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { marginTop: spacing.lg, borderRadius: 20, padding: spacing.md, gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, borderTopWidth: StyleSheet.hairlineWidth },
  steps: { flexDirection: 'row', gap: 3 },
  step: { width: 18, height: 6, borderRadius: 3 },
  amount: { minWidth: 72, alignItems: 'flex-end' },
  bold: { fontWeight: '700' },
  help: { gap: 6 },
  link: { ...touchTarget, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
});
