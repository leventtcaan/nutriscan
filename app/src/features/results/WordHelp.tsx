import { useEffect, useReducer, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { ApiClient } from '../../api/client';
import type { AnalysisResponse, WordMeaning } from '../../api/types';
import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { displayText } from '../../i18n/displayText';
import { spacing, typography, useReducedMotion, useTheme } from '../../theme';

const MAX_WORDS = 6;
const MAX_LENGTH = 60;
const UNREAD = new Set(['unknown', 'abstain', 'ambiguous']);

/** The words nobody recognised, as printed, while a result is open. Numbers and long garbled lines cannot be explained. */
export function unreadWords({ mentions, results }: AnalysisResponse): string[] {
  if (!results.some(({ outcome }) => outcome === 'UNVERIFIED')) return [];
  return [...new Set(mentions.flatMap(({ raw, match }) => {
    const word = UNREAD.has(match.method) ? displayText(raw.replace(/\s+/g, ' ').trim()) : null;
    return word && word.length <= MAX_LENGTH && /\p{L}{3}/u.test(word) ? [word] : [];
  }))].slice(0, MAX_WORDS);
}

/** Answers of this run of the app, so opening a screen again asks nothing. Never written to the phone. */
const told = new Map<string, WordMeaning>();
export const forgetWords = () => told.clear();

interface WordHelpProps {
  words: readonly string[];
  client: ApiClient;
  /** What to do about a word that could not be read: the label again, or the text. */
  fix?: { label: string; onPress: () => void };
}

/**
 * Says what the words outside our list mean, without being asked. A word that means nothing in any language was misread,
 * so it gets a way to fix it instead of an explanation. The result above stays as it is.
 */
export function WordHelp({ words, client, fix }: WordHelpProps) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const failed = useRef(false);
  const missing = words.filter((word) => !told.has(word));
  const key = missing.join('\n');

  useEffect(() => {
    if (!key || !client.explainWords) return undefined;
    let active = true;
    client.explainWords(key.split('\n')).then(
      (meanings) => { meanings.forEach((meaning) => told.set(meaning.word, meaning)); },
      // Nothing is lost without it: the result already says how many words it could not use.
      () => { failed.current = true; },
    ).finally(() => { if (active) refresh(); });
    return () => { active = false; };
  }, [client, key]);

  if (words.length === 0 || !client.explainWords || (missing.length > 0 && failed.current)) return null;
  const muted = [typography.note, { color: colors.muted }];
  if (missing.length > 0) {
    return (
      <View testID="word-help" accessible accessibilityRole="progressbar" accessibilityLabel={t('words.asking')} style={[styles.box, styles.asking, { backgroundColor: colors.soft }]}>
        <ActivityIndicator color={colors.accent} animating={!reduceMotion} hidesWhenStopped={false} />
        <Text style={muted}>{t('words.asking')}</Text>
      </View>
    );
  }
  const known = words.flatMap((word) => {
    const meaning = told.get(word)!;
    return meaning.known && meaning.name_tr ? [{ ...meaning, name: meaning.name_tr }] : [];
  });
  const misread = words.filter((word) => !told.get(word)!.known);
  return (
    <>
      {known.length > 0 && (
        <View testID="word-help" style={[styles.box, { backgroundColor: colors.soft }]}>
          <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('words.title')}</Text>
          {known.map(({ word, name, language_tr, what_tr }) => {
            const translated = name.toLocaleLowerCase('tr-TR') !== word.toLocaleLowerCase('tr-TR');
            return (
              <View key={word} accessible style={[styles.word, { borderColor: colors.line }]}>
                <Text style={[typography.body, styles.name, { color: colors.text }]}>{name.charAt(0).toLocaleUpperCase('tr-TR') + name.slice(1)}</Text>
                {translated && <Text style={muted}>{[word, language_tr].filter(Boolean).join(t('results.separator'))}</Text>}
                {what_tr ? <Text style={[typography.note, { color: colors.text }]}>{what_tr}</Text> : null}
              </View>
            );
          })}
          <Text style={muted}>{t('words.note')}</Text>
        </View>
      )}
      {misread.length > 0 && fix && (
        <View testID="misread" style={[styles.box, { backgroundColor: colors.soft }]}>
          <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('words.misreadTitle')}</Text>
          <Text style={[typography.body, { color: colors.text }]}>{t('words.misread', { words: misread.map((word) => `“${word}”`).join(', ') })}</Text>
          <Button variant="pill" align="start" label={fix.label} onPress={fix.onPress} />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs, borderRadius: 18, padding: spacing.md, marginTop: spacing.sm },
  asking: { flexDirection: 'row', alignItems: 'center' },
  word: { gap: 2, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.xs },
  name: { fontWeight: '700' },
});
