import { useEffect, useReducer } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ApiClient } from '../../api/client';
import type { AnalysisResponse, WordMeaning } from '../../api/types';
import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { displayText } from '../../i18n/displayText';
import { spacing, typography, useTheme } from '../../theme';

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

interface Words {
  known: (WordMeaning & { name: string })[];
  /** Means nothing in any language, so it was misread. */
  misread: string[];
}

/** What the words outside our list mean, asked without being told to. Empty until the answer is there, or without one. */
export function useWords(words: readonly string[], client: ApiClient): Words {
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const key = words.filter((word) => !told.has(word)).join('\n');

  useEffect(() => {
    if (!key || !client.explainWords) return undefined;
    let active = true;
    client.explainWords(key.split('\n')).then((meanings) => {
      meanings.forEach((meaning) => told.set(meaning.word, meaning));
      if (active) refresh();
      // Nothing is lost without it: the result already says how many words it could not use.
    }, () => undefined);
    return () => { active = false; };
  }, [client, key]);

  const answered = words.flatMap((word) => told.get(word) ?? []);
  return {
    known: answered.flatMap((meaning) => (meaning.known && meaning.name_tr ? [{ ...meaning, name: meaning.name_tr }] : [])),
    misread: answered.filter(({ known }) => !known).map(({ word }) => word),
  };
}

/** The label's foreign or rare words with what they are. */
export function WordMeanings({ known }: Pick<Words, 'known'>) {
  const { colors } = useTheme();
  if (known.length === 0) return null;
  const muted = [typography.note, { color: colors.muted }];
  return (
    <View testID="word-help" style={styles.plain}>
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
  );
}

/** A misread word gets a way to fix it instead of an explanation. */
export function Misread({ misread, fix }: Pick<Words, 'misread'> & { fix: { label: string; onPress: () => void } }) {
  const { colors } = useTheme();
  if (misread.length === 0) return null;
  // One example is enough to look at the pack; the whole list would bury the answer.
  const [first, ...rest] = misread;
  const word = `“${first}”`;
  const text = rest.length > 0 ? t('words.misreadMore', { word, count: rest.length }) : t('words.misread', { word });
  return (
    <View testID="misread" style={[styles.box, { backgroundColor: colors.paper }]}>
      <Text style={[typography.body, { color: colors.text }]}>{text}</Text>
      <Button variant="pill" align="start" label={fix.label} onPress={fix.onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs, borderRadius: 24, padding: spacing.md, marginBottom: spacing.sm },
  plain: { gap: spacing.xs, marginTop: spacing.sm },
  word: { gap: 2, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.xs },
  name: { fontWeight: '700' },
});
