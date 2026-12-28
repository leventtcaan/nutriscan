import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { KnownProduct } from '../../api/types';
import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { fixed, spacing, typography, useTheme } from '../../theme';
import { highlight, type MarkedWord } from './marks';

const LONG = 320;
const LONGEST_STATEMENT = 160;
const LINES = 6;

/**
 * The ingredients in words, for a product without a photo of its label. A record can hold the whole back of the pack:
 * the rules read all of it, the screen shows the list, and what decided a result outside the list is named under it.
 */
export function LabelText({ text, words, record }: { text: string; words: readonly MarkedWord[]; record: KnownProduct | null }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const shown = (record?.shown_text ?? record?.ingredients_text ?? text).trim();
  const statements = (record?.pack_statements ?? []).filter((each) => each.length <= LONGEST_STATEMENT && !shown.includes(each)).join('\n');
  const marked = (part: string) => highlight(part, words);
  const seen = [...marked(shown), ...marked(statements)].flatMap(({ text: part, outcome }) => (outcome ? [part.toLocaleLowerCase('tr-TR')] : []));
  const elsewhere = record ? [...new Set(words.filter(({ raw, name }) => (
    ![raw, name].some((word) => seen.some((part) => part.includes(word.toLocaleLowerCase('tr-TR')))))).map(({ name }) => name))] : [];
  const draw = (part: string) => marked(part).map(({ text: piece, outcome }, index) => (
    <Text
      key={index}
      style={outcome && [styles.word, outcome === 'NOT_SUITABLE' ? { color: colors.danger, textDecorationLine: 'underline' }
        : { color: fixed.ink, backgroundColor: fixed.yellow }]}
    >
      {piece}
    </Text>
  ));

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('product.text')}</Text>
      <Text testID="label-text" numberOfLines={shown.length > LONG && !open ? LINES : undefined} style={[typography.label, { color: colors.muted }]}>{draw(shown)}</Text>
      {shown.length > LONG && <Button variant="text" align="start" expanded={open} label={t(open ? 'product.textLess' : 'product.textMore')} onPress={() => setOpen(!open)} />}
      {statements !== '' && <Text style={[typography.label, { color: colors.muted }]}>{draw(statements)}</Text>}
      {elsewhere.length > 0 && <Text testID="elsewhere" style={[typography.note, { color: colors.text }]}>{t('product.elsewhere', { words: elsewhere.join(', ') })}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6, marginTop: spacing.lg },
  word: { fontWeight: '700' },
});
