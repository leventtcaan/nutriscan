import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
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

/** The words that kept a result open, as printed. Numbers and long garbled lines are nothing anybody could explain. */
export function unreadWords({ mentions, results }: AnalysisResponse): string[] {
  const ids = new Set(results.flatMap(({ outcome, unknown_mentions = [] }) => (outcome === 'UNVERIFIED' ? unknown_mentions : [])));
  return [...new Set(mentions.flatMap(({ id, raw, match }) => {
    const word = ids.has(id) && UNREAD.has(match.method) ? displayText(raw.replace(/\s+/g, ' ').trim()) : null;
    return word && word.length <= MAX_LENGTH && /\p{L}{3}/u.test(word) ? [word] : [];
  }))].slice(0, MAX_WORDS);
}

/** Answers of this run of the app, so opening a screen again asks nothing. Never written to the phone. */
const told = new Map<string, WordMeaning>();
export const forgetWords = () => told.clear();

/** What the unread words mean, told by a language model when asked. It explains; the result above stays as it is. */
export function WordHelp({ words, client }: { words: readonly string[]; client: ApiClient }) {
  const { colors } = useTheme();
  const [state, setState] = useState<'idle' | 'asking' | 'failed'>('idle');
  const [, refresh] = useState(0);
  if (words.length === 0 || !client.explainWords) return null;
  const missing = words.filter((word) => !told.has(word));
  const muted = [typography.note, { color: colors.muted }];

  async function ask() {
    setState('asking');
    try {
      for (const meaning of await client.explainWords!(missing)) told.set(meaning.word, meaning);
      setState('idle');
      refresh((count) => count + 1);
    } catch {
      setState('failed');
    }
  }

  return (
    <View testID="word-help" style={[styles.box, { backgroundColor: colors.soft }]}>
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('words.title', { count: words.length })}</Text>
      {missing.length > 0 ? (
        <>
          <Text style={[typography.body, { color: colors.text }]}>{words.join(', ')}</Text>
          {state === 'asking' ? (
            <View accessible accessibilityRole="progressbar" accessibilityLabel={t('words.asking')} style={styles.asking}>
              <ActivityIndicator color={colors.accent} />
              <Text style={muted}>{t('words.asking')}</Text>
            </View>
          ) : <Button variant="pill" align="start" label={t(state === 'failed' ? 'common.retry' : 'words.ask')} onPress={() => { void ask(); }} />}
          <Text accessibilityLiveRegion="polite" style={muted}>{t(state === 'failed' ? 'words.failed' : 'words.sent')}</Text>
        </>
      ) : (
        <>
          {words.map((word) => {
            const { known, name_tr, language_tr, what_tr } = told.get(word)!;
            const renamed = name_tr && name_tr.toLocaleLowerCase('tr-TR') !== word.toLocaleLowerCase('tr-TR');
            return (
              <View key={word} accessible style={[styles.word, { borderColor: colors.line }]}>
                <Text style={[typography.body, styles.name, { color: colors.text }]}>{known && renamed ? name_tr : word}</Text>
                {known && renamed && <Text style={muted}>{[word, language_tr].filter(Boolean).join(t('results.separator'))}</Text>}
                {(!known || what_tr) && <Text style={[typography.body, { color: colors.text }]}>{known ? what_tr : t('words.unknown')}</Text>}
              </View>
            );
          })}
          <Text accessibilityLiveRegion="polite" style={muted}>{t('words.note')}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs, borderRadius: 18, padding: spacing.md, marginTop: spacing.sm },
  asking: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  word: { gap: 2, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.xs },
  name: { fontWeight: '700' },
});
