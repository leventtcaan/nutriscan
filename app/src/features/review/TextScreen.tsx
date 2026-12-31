import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { getSession, submitText, unreadLines, updateSession, useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { unknownMentionTexts } from '../why/whyModel';
import { validateDraft } from './reviewModel';

/** Shows the text that was read, or takes it by hand. */
export function TextScreen({ onSubmit, onBack }: { onSubmit: () => void; onBack: () => void }) {
  const session = useSession();
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  // Kept outside React state: typing must not redraw the screen on every key.
  // A product known by its name alone has no list yet. Its name must not stand here to be confirmed as one.
  const nameOnly = session.record !== null && !session.record.ingredients_text;
  const text = useRef(session.unsentText ?? (nameOnly ? '' : session.draft.ingredientsText));
  const initial = useRef(text.current).current;
  const submitted = useRef(false);
  const unread = !nameOnly && unreadLines(session);
  const unknown = nameOnly ? [] : unknownMentionTexts(session.analysis);

  useEffect(() => () => {
    if (!submitted.current && text.current !== initial) updateSession({ unsentText: text.current });
  }, []);

  function submit() {
    const { ingredients } = validateDraft({ ...session.draft, ingredientsText: text.current });
    if (ingredients) {
      setError(t(ingredients === 'empty' ? 'text.empty' : 'text.tooLong'));
      input.current?.focus();
      return;
    }
    submitted.current = true;
    submitText(text.current);
    onSubmit();
  }

  function focusMention(mention: string) {
    const start = text.current.toLocaleLowerCase('tr-TR').indexOf(mention.toLocaleLowerCase('tr-TR'));
    input.current?.focus();
    if (start >= 0) input.current?.setSelection(start, start + mention.length);
  }

  return (
    <Screen
      title={t(session.label ? 'text.readTitle' : 'text.typeTitle')}
      onBack={onBack}
      scroll={false}
      footer={(
        <>
          {error && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.note, styles.strong, { color: colors.danger }]}>{error}</Text>}
          <Button label={t(unread ? 'text.submitChecked' : 'text.submit')} onPress={submit} />
        </>
      )}
    >
      <View style={styles.content}>
        {unread && <Text style={[typography.body, { color: colors.text }]}>{t('text.unread')}</Text>}
        {unknown.length > 0 && (
          <View style={styles.unknown}>
            <Text style={[typography.note, { color: colors.muted }]}>{t('text.unknownMentions')}</Text>
            {/* Bounded, so many phrases never push the text itself out of reach. */}
            <ScrollView style={styles.chipArea} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
              {unknown.map((mention) => (
                <Pressable
                  key={mention}
                  accessibilityRole="button"
                  accessibilityLabel={t('text.unknownEdit', { mention })}
                  onPress={() => focusMention(mention)}
                  style={[styles.chip, { backgroundColor: colors.soft }]}
                >
                  <Text style={[typography.note, styles.strong, { color: colors.text }]}>{mention}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
        {/* No maxLength: cutting a pasted text silently could drop the "içerebilir" line at its end. */}
        <TextInput
          ref={input}
          multiline
          defaultValue={initial}
          accessibilityLabel={t('text.label')}
          accessibilityHint={error ?? undefined}
          autoFocus={initial === ''}
          autoCorrect={false}
          placeholder={t('text.placeholder')}
          placeholderTextColor={colors.muted}
          onChangeText={(value) => {
            text.current = value;
            if (error) setError(null);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[typography.label, styles.input, { backgroundColor: colors.soft, color: colors.text, borderColor: focused ? colors.accent : colors.soft }]}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.xs, gap: spacing.sm },
  input: { ...touchTarget, flex: 1, maxHeight: 420, minHeight: 120, borderWidth: 2, borderRadius: 14, paddingHorizontal: spacing.md, paddingVertical: 13, textAlignVertical: 'top' },
  unknown: { gap: spacing.xs },
  chipArea: { flexGrow: 0, maxHeight: 104 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { ...touchTarget, justifyContent: 'center', borderRadius: 22, paddingHorizontal: spacing.md },
  strong: { fontWeight: '700' },
});
