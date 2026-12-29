import { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { Button } from '../../components/Button';
import { ConditionImage } from '../../components/ConditionImage';
import { Icon } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { type Basis, markAbsent, type NutritionField, setNutrient, useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { nutrientInRange, nutrientLabel, NUTRITION_FIELDS } from './reviewModel';

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '<'] as const;
const bases = ['per_100g', 'per_100ml'] as const;

/** "0,3" as typed on the pad; at most four digits, one comma. */
export function pressKey(current: string, key: typeof keys[number]): string {
  if (key === '<') return current.slice(0, -1);
  if (key === ',') return current.includes(',') ? current : `${current || '0'},`;
  if (current.replace(',', '').length >= 4) return current;
  return current === '0' ? key : current + key;
}

const Pad = memo(function Pad({ onKey }: { onKey: (key: typeof keys[number]) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.pad}>
      {keys.map((key) => (
        <Pressable
          key={key}
          accessibilityRole="keyboardkey"
          accessibilityLabel={key === '<' ? t('value.delete') : key === ',' ? t('value.comma') : key}
          onPress={() => onKey(key)}
          style={({ pressed }) => [styles.key, { backgroundColor: pressed ? colors.line : colors.soft }]}
        >
          {key === '<'
            ? <Icon name="back" color={colors.text} />
            : <Text maxFontSizeMultiplier={1.4} style={[styles.keyText, { color: colors.text }]}>{key}</Text>}
        </Pressable>
      ))}
    </View>
  );
});

interface ValueScreenProps {
  field: NutritionField;
  /** Read from a photo of the table. Filled in, but it counts only after the user says so. */
  read?: { value: string; basis: Basis };
  onPhoto?: () => void;
  onDone: () => void;
  onBack: () => void;
}

export function ValueScreen({ field: requested, read, onPhoto, onDone, onBack }: ValueScreenProps) {
  const { draft, label } = useSession();
  const { colors } = useTheme();
  const hasValues = Object.keys(draft.nutrition).length > 0;
  // Labels print salt or sodium. Typing one as the other would be wrong by a factor of 2.5, so the user can switch.
  const [field, setField] = useState<NutritionField>(!read && requested === 'salt_g' && draft.nutrition.sodium_g !== undefined ? 'sodium_g' : requested);
  const other = field === 'salt_g' ? 'sodium_g' : field === 'sodium_g' ? 'salt_g' : null;
  const [basis, setBasis] = useState<Basis>(read ? read.basis : !hasValues && label ? label.basis : draft.basis);
  const [value, setValue] = useState(read?.value ?? draft.nutrition[field] ?? '');
  const [error, setError] = useState<string | null>(null);
  const drawing = field === 'salt_g' || field === 'sodium_g' ? 'hipertansiyon' : field === 'fat_g' || field === 'saturated_fat_g' ? null : 'diyabet';
  const dropsOthers = basis !== draft.basis && Object.keys(draft.nutrition).some((key) => key !== field && key !== other);

  const onKey = useCallback((key: typeof keys[number]) => {
    setError(null);
    setValue((current) => pressKey(current, key));
  }, []);

  function submit() {
    const typed = value.replace(/,$/, '');
    if (!typed) return setError(t('value.empty'));
    if (!nutrientInRange(field, typed)) {
      return setError(t('value.tooLarge', { max: NUTRITION_FIELDS.find(({ key }) => key === field)?.max ?? 100 }));
    }
    setNutrient(field, typed, basis);
    return onDone();
  }

  return (
    <Screen
      onBack={onBack}
      footer={(
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button variant="text" label={t('value.absent')} onPress={() => { markAbsent(requested); onDone(); }} />
          </View>
          <View style={styles.action}><Button label={t('value.done')} onPress={submit} /></View>
        </View>
      )}
    >
      <View style={styles.head}>
        {drawing && <ConditionImage conditionId={drawing} size={92} />}
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.question, { color: colors.text }]}>
          {t(`value.question.${basis}`, { name: nutrientLabel(field, true) })}
        </Text>
        <View style={[styles.segments, { backgroundColor: colors.soft }]}>
          {bases.map((item) => (
            <Pressable
              key={item}
              accessibilityRole="radio"
              accessibilityLabel={t(`value.basis.${item}`)}
              accessibilityState={{ checked: basis === item }}
              onPress={() => setBasis(item)}
              style={[styles.segment, basis === item && { backgroundColor: colors.paper }]}
            >
              <Text style={[typography.note, styles.strong, { color: basis === item ? colors.text : colors.muted }]}>{t(`value.basis.${item}`)}</Text>
            </Pressable>
          ))}
        </View>
        <Text accessibilityLiveRegion="polite" accessibilityLabel={t('value.current', { value: value || '0' })} maxFontSizeMultiplier={1.3}
          style={[styles.value, { color: value ? colors.text : colors.line }]}
        >
          {value || '0'}<Text style={[styles.unit, { color: colors.text }]}> g</Text>
        </Text>
        {read && value === read.value && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.muted }]}>{t('value.read')}</Text>}
        {(error || dropsOthers) && (
          <Text accessibilityLiveRegion="polite" style={[typography.note, styles.strong, styles.error, { color: colors.danger }]}>
            {error ?? t('value.dropsOthers')}
          </Text>
        )}
      </View>
      {onPhoto && <View style={styles.photo}><Button variant="pill" label={t('value.photo')} onPress={onPhoto} /></View>}
      <Pad onKey={onKey} />
      {other && (
        <Button
          variant="text"
          label={t('value.switch', { name: nutrientLabel(other, true) })}
          onPress={() => { setField(other); setValue(draft.nutrition[other] ?? ''); setError(null); }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: spacing.xs, paddingBottom: spacing.sm },
  question: { fontSize: 26, lineHeight: 31, textAlign: 'center' },
  segments: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', borderRadius: 14, padding: 3, marginTop: 4 },
  segment: { ...touchTarget, justifyContent: 'center', borderRadius: 11, paddingHorizontal: spacing.md },
  strong: { fontWeight: '700' },
  value: { fontSize: 76, lineHeight: 88, fontWeight: '800', marginVertical: spacing.sm },
  unit: { fontSize: 28, fontWeight: '800' },
  error: { textAlign: 'center' },
  photo: { marginBottom: 12 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  key: { ...touchTarget, height: 52, flexGrow: 1, flexBasis: '31%', borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontSize: 25, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  action: { flexGrow: 1, flexBasis: 140 },
});
