import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { getSession, type Draft, updateSession, useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { unknownMentionTexts } from '../why/whyModel';
import {
  countIngredientsCharacters,
  MAX_INGREDIENTS_LENGTH,
  NUTRITION_FIELDS,
  nutrientLabel,
  nutritionInputField,
  requiredNutritionFields,
  validateDraft,
} from './reviewModel';

interface ReviewScreenProps {
  onSubmit: () => void;
  focusField?: string;
}

const bases = ['per_100g', 'per_100ml'] as const;

function touchField(field: string, patch?: Partial<Draft>): void {
  const { draft, reviewTouched } = getSession();
  const touched = reviewTouched.has(field) ? reviewTouched : new Set([...reviewTouched, field]);
  if (patch || touched !== reviewTouched) {
    updateSession({ draft: patch ? { ...draft, ...patch } : draft, reviewTouched: touched });
  }
}

export function ReviewScreen({ onSubmit, focusField }: ReviewScreenProps) {
  const { draft, analysis, catalog, selected, reviewTouched } = useSession();
  const { colors } = useTheme();
  const [showOther, setShowOther] = useState(false);
  const ingredients = useRef<ComponentRef<typeof TextInput>>(null);
  const validation = validateDraft(draft);
  const ingredientsLabel = t('review.ingredientsLabel');
  const ingredientsRequested = focusField === 'ingredients_text';
  const unknownMentions = ingredientsRequested ? unknownMentionTexts(analysis) : [];
  const requestedId = focusField && nutritionInputField(focusField);
  const requestedField = NUTRITION_FIELDS.find(({ key }) => key === requestedId);
  const requiredIds = requiredNutritionFields(catalog, selected);
  const openFields = requestedField ? [requestedField] : NUTRITION_FIELDS.filter(({ key }) => requiredIds.has(key));
  const otherFields = NUTRITION_FIELDS.filter((field) => !openFields.includes(field));
  const heading = [typography.heading, { color: colors.text }];
  const body = [typography.body, { color: colors.text }];
  const note = [typography.note, { color: colors.mutedText }];
  const inputColors = { backgroundColor: colors.surface, color: colors.text, borderColor: colors.controlBorder };
  const errorStyle = [typography.note, { color: colors.errorText }];

  function focusMention(mention: string) {
    const start = draft.ingredientsText.toLocaleLowerCase('tr-TR').indexOf(mention.toLocaleLowerCase('tr-TR'));
    ingredients.current?.focus();
    if (start >= 0) {
      ingredients.current?.setSelection(start, start + mention.length);
    }
  }

  function renderBasis() {
    return (
      <>
        <Text style={note}>{t('review.basisLabel')}</Text>
        <View style={styles.inline}>
          {bases.map((basis) => (
            <Button
              key={basis}
              label={t(`review.basis.${basis}`)}
              selected={draft.basis === basis}
              onPress={() => updateSession({ draft: { ...getSession().draft, basis } })}
            />
          ))}
        </View>
      </>
    );
  }

  function renderField({ key, max }: typeof NUTRITION_FIELDS[number]) {
    const label = nutrientLabel(key);
    const requested = requestedField?.key === key;
    const error = validation.fields[key];
    const errorText = error && reviewTouched.has(key)
      ? t(`review.error.${error}`, max === null ? undefined : { max })
      : undefined;
    return (
      <View key={key} style={styles.field}>
        {requested && <Text style={note}>{t('review.requestedField')}</Text>}
        <Text style={body}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={errorText ?? (requested ? t('review.requestedField') : undefined)}
          autoFocus={requested}
          keyboardType="decimal-pad"
          style={[styles.input, inputColors, requested && { borderColor: colors.button, borderWidth: 2 }]}
          value={draft.nutrition[key] ?? ''}
          onBlur={() => touchField(key)}
          onChangeText={(value) => touchField(key, { nutrition: { ...getSession().draft.nutrition, [key]: value } })}
        />
        {errorText && <Text accessibilityLiveRegion="polite" style={errorStyle}>{errorText}</Text>}
      </View>
    );
  }

  const invalidHidden = !showOther && otherFields.some(({ key }) => validation.fields[key]);
  const incomplete = validation.ingredients === 'empty';
  const ingredientsError = validation.ingredients === 'tooLong' && (ingredientsRequested || reviewTouched.has('ingredients_text'))
    ? t('review.error.tooLong')
    : undefined;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.section}>
          <Text accessibilityRole="header" style={heading}>{ingredientsLabel}</Text>
          {unknownMentions.length > 0 && (
            <>
              <Text style={note}>{t('review.unknownMentions')}</Text>
              <View style={styles.inline}>
                {unknownMentions.map((mention) => (
                  <Button
                    key={mention}
                    label={mention}
                    accessibilityLabel={t('review.unknownEdit', { mention })}
                    variant="chip"
                    onPress={() => focusMention(mention)}
                  />
                ))}
              </View>
            </>
          )}
          <TextInput
            ref={ingredients}
            multiline
            accessibilityLabel={ingredientsLabel}
            accessibilityHint={ingredientsError}
            autoFocus={ingredientsRequested}
            placeholder={t('review.ingredientsPlaceholder')}
            placeholderTextColor={colors.mutedText}
            style={[styles.input, styles.ingredientsInput, inputColors]}
            value={draft.ingredientsText}
            onBlur={() => touchField('ingredients_text')}
            onChangeText={(ingredientsText) => touchField('ingredients_text', { ingredientsText })}
          />
          <Text style={note}>
            {t('review.counter', { count: countIngredientsCharacters(draft.ingredientsText), max: MAX_INGREDIENTS_LENGTH })}
          </Text>
          {ingredientsError && (
            <Text accessibilityLiveRegion="polite" style={errorStyle}>{ingredientsError}</Text>
          )}
        </View>
        {openFields.length > 0 && (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={heading}>
              {t(requestedField ? 'review.nutritionRequestedTitle' : 'review.nutritionTitle')}
            </Text>
            {renderBasis()}
            {openFields.map(renderField)}
          </View>
        )}
        {otherFields.length > 0 && (
          <View style={[styles.section, styles.disclosure, { borderColor: colors.border }]}>
            <Button
              label={t(showOther ? 'common.collapse' : 'common.expand', { label: t('review.otherNutrition') })}
              accessibilityLabel={t('review.otherNutrition')}
              expanded={showOther}
              variant="text"
              onPress={() => setShowOther(!showOther)}
              fullWidth
            />
            {showOther && (
              <>
                {openFields.length === 0 && renderBasis()}
                {otherFields.map(renderField)}
              </>
            )}
          </View>
        )}
        <View style={styles.section}>
          {!NUTRITION_FIELDS.some(({ key }) => draft.nutrition[key]?.trim()) && (
            <Text style={note}>{t('review.nutritionNote')}</Text>
          )}
          <Button label={t('review.analyze')} disabled={!validation.valid} onPress={onSubmit} fullWidth />
          {incomplete && <Text style={note}>{t('review.ingredientsRequired')}</Text>}
          {invalidHidden && <Text style={note}>{t('review.correctFields')}</Text>}
        </View>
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
    paddingVertical: spacing.lg,
    gap: spacing.lg,
  },
  section: { gap: spacing.xs },
  input: {
    ...typography.body,
    ...touchTarget,
    borderWidth: 1,
    borderRadius: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  ingredientsInput: { minHeight: 144, textAlignVertical: 'top' },
  inline: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  field: { gap: 4, marginBottom: spacing.xs },
  disclosure: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
});
