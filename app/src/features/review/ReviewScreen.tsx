import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { getSession, type Draft, updateSession, useSession } from '../../state/session';
import { spacing, typography, useTheme } from '../../theme';
import { unknownMentionTexts } from '../why/whyModel';
import {
  countIngredientsCharacters,
  MAX_INGREDIENTS_LENGTH,
  NUTRITION_FIELDS,
  validateDraft,
} from './reviewModel';

interface ReviewScreenProps {
  onSubmit: () => void;
  focusField?: string;
}

const bases = ['per_100g', 'per_100ml'] as const;

function updateDraft(patch: Partial<Draft>): void {
  updateSession({ draft: { ...getSession().draft, ...patch } });
}

export function ReviewScreen({ onSubmit, focusField }: ReviewScreenProps) {
  const { draft, analysis } = useSession();
  const { colors } = useTheme();
  const validation = validateDraft(draft);
  const ingredientsLabel = t('review.ingredientsLabel');
  const inputColors = { backgroundColor: colors.surface, color: colors.text, borderColor: colors.controlBorder };
  const ingredientsRequested = focusField === 'ingredients_text';
  const unknownMentions = ingredientsRequested ? unknownMentionTexts(analysis) : [];
  const errorStyle = [styles.body, { color: colors.errorText }];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
            {ingredientsLabel}
          </Text>
          <TextInput
            multiline
            accessibilityLabel={ingredientsLabel}
            autoFocus={ingredientsRequested}
            placeholder={t('review.ingredientsPlaceholder')}
            placeholderTextColor={colors.mutedText}
            style={[styles.input, styles.ingredientsInput, inputColors]}
            value={draft.ingredientsText}
            onChangeText={(ingredientsText) => updateDraft({ ingredientsText })}
          />
          <Text style={[styles.note, { color: colors.mutedText }]}>
            {t('review.counter', {
              count: countIngredientsCharacters(draft.ingredientsText),
              max: MAX_INGREDIENTS_LENGTH,
            })}
          </Text>
          {unknownMentions.length > 0 && (
            <Text style={[
              styles.note,
              styles.requested,
              { color: colors.note.text, backgroundColor: colors.note.background, borderColor: colors.note.text },
            ]}>
              {t('review.unknownMentions', { mentions: unknownMentions.join(', ') })}
            </Text>
          )}
          {validation.ingredients && (
            <Text accessibilityLiveRegion="polite" style={errorStyle}>
              {t(validation.ingredients === 'empty' ? 'review.ingredientsRequired' : 'review.error.tooLong')}
            </Text>
          )}
        </View>
        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
            {t('review.nutritionTitle')}
          </Text>
          <Text style={[styles.body, { color: colors.mutedText }]}>{t('review.nutritionNote')}</Text>
          <Text style={[styles.body, { color: colors.text }]}>{t('review.basisLabel')}</Text>
          <View style={styles.basisOptions}>
            {bases.map((basis) => (
              <Button
                key={basis}
                label={t(`review.basis.${basis}`)}
                selected={draft.basis === basis}
                onPress={() => updateDraft({ basis })}
              />
            ))}
          </View>
          {NUTRITION_FIELDS.map(({ key, max }) => {
            const label = t(`nutrition.${key}`);
            const requested = focusField === key;
            const error = validation.fields[key];
            return (
              <View
                key={key}
                style={[
                  styles.field,
                  requested && [styles.requested, { backgroundColor: colors.note.background, borderColor: colors.note.text }],
                ]}
              >
                {requested && (
                  <Text style={[styles.note, { color: colors.note.text }]}>{t('review.requestedField')}</Text>
                )}
                <Text style={[styles.body, { color: colors.text }]}>{label}</Text>
                <TextInput
                  key={requested ? 'requested' : 'input'}
                  accessibilityLabel={label}
                  accessibilityHint={requested ? t('review.requestedField') : undefined}
                  autoFocus={requested}
                  keyboardType="decimal-pad"
                  style={[styles.input, inputColors]}
                  value={draft.nutrition[key] ?? ''}
                  onChangeText={(value) => updateDraft({ nutrition: { ...getSession().draft.nutrition, [key]: value } })}
                />
                {error && (
                  <Text accessibilityLiveRegion="polite" style={errorStyle}>
                    {t(`review.error.${error}`, max === null ? undefined : { max })}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
        <Button label={t('review.analyze')} disabled={!validation.valid} onPress={onSubmit} />
      </ScrollView>
    </KeyboardAvoidingView>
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
    gap: spacing.lg,
  },
  section: { gap: spacing.sm },
  heading: typography.heading,
  body: typography.body,
  note: typography.note,
  input: {
    ...typography.body,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  ingredientsInput: { minHeight: 144, textAlignVertical: 'top' },
  basisOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  field: { gap: spacing.xs },
  requested: { padding: spacing.sm, borderWidth: 1, borderRadius: spacing.xs },
});
