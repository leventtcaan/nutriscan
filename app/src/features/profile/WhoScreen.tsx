import { useRef, useState } from 'react';
import { Pressable, StyleSheet, type TextInput as NativeTextInput, View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { addPerson, choosePerson, PersonError } from '../../state/people';
import { getSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';

const suggestions = ['who.mother', 'who.father', 'who.child'] as const;

interface WhoScreenProps {
  /** Someone else joins; without it the first person is chosen. */
  adding?: boolean;
  onDone: () => void;
  onBack?: () => void;
}

export function WhoScreen({ adding = false, onDone, onBack }: WhoScreenProps) {
  const { colors } = useTheme();
  const [name, setName] = useState(adding ? '' : getSession().personName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const working = useRef(false);
  const input = useRef<NativeTextInput>(null);
  const hasSelf = adding && getSession().people.some((person) => person.name === null);

  async function choose(next: string | null) {
    if (working.current) return;
    if (next === '') {
      setError(t('who.empty'));
      return;
    }
    working.current = true;
    try {
      await (adding ? addPerson(next) : choosePerson(next));
      onDone();
    } catch (reason) {
      setError(t(reason instanceof PersonError ? 'person.duplicate' : 'who.saveError'));
    } finally {
      working.current = false;
    }
  }

  return (
    <Screen
      onBack={onBack}
      progress={adding ? undefined : 0.5}
      footer={(
        <>
          {error && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.note, styles.strong, { color: colors.danger }]}>{error}</Text>}
          <Button label={t('common.continue')} onPress={() => void choose(name.trim())} />
        </>
      )}
    >
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, { color: colors.text }]}>{t(adding ? 'who.addTitle' : 'who.title')}</Text>
      {!hasSelf && <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('who.self')}
        onPress={() => void choose(null)}
        style={({ pressed }) => [styles.row, styles.first, { backgroundColor: colors.soft }, pressed && styles.dimmed]}
      >
        <Icon name="person" size={30} color={colors.accent} />
        <Text style={[styles.rowText, { color: colors.text }]}>{t('who.self')}</Text>
        <Icon name="forward" color={colors.text} />
      </Pressable>}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('who.other')}
        onPress={() => input.current?.focus()}
        style={({ pressed }) => [styles.row, pressed && styles.dimmed]}
      >
        <Icon name="plus" size={30} color={colors.accent} />
        <Text style={[styles.rowText, { color: colors.text }]}>{t('who.other')}</Text>
      </Pressable>
      <View style={styles.indent}>
        <View style={styles.chips}>
          {suggestions.map((key) => {
            const chosen = name === t(key);
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={t(key)}
                accessibilityState={{ selected: chosen }}
                onPress={() => { setName(t(key)); setError(null); }}
                style={[styles.chip, { backgroundColor: chosen ? colors.accent : colors.soft }]}
              >
                <Text style={[typography.body, styles.strong, { color: chosen ? colors.onAccent : colors.text }]}>{t(key)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[typography.body, styles.strong, { color: colors.text }]}>{t('who.nameLabel')}</Text>
        <TextInput
          ref={input}
          accessibilityLabel={t('who.nameLabel')}
          accessibilityHint={t('who.nameNote')}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={16}
          placeholder={t('who.placeholder')}
          placeholderTextColor={colors.muted}
          value={name}
          onChangeText={(value) => { setName(value); setError(null); }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={() => void choose(name.trim())}
          returnKeyType="done"
          style={[typography.button, styles.input, { color: colors.text, backgroundColor: colors.soft, borderColor: focused ? colors.accent : colors.soft }]}
        />
        <Text style={[typography.note, { color: colors.muted }]}>{t('who.nameNote')}</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: 22, marginBottom: spacing.sm, borderRadius: 20 },
  row: { ...touchTarget, minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md },
  rowText: { flex: 1, fontSize: 21, lineHeight: 27, fontWeight: '700' },
  dimmed: { opacity: 0.6 },
  indent: { paddingHorizontal: spacing.md, gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm },
  chip: { ...touchTarget, justifyContent: 'center', borderRadius: 22, paddingHorizontal: spacing.md },
  input: { ...touchTarget, minHeight: 54, borderWidth: 2, borderRadius: 14, paddingHorizontal: spacing.md, fontWeight: '500' },
  strong: { fontWeight: '700' },
});
