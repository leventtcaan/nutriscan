import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AnalysisResponse, KnownProduct } from '../../api/types';
import { Button } from '../../components/Button';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { fixed, spacing, typography, useTheme } from '../../theme';
import { ingredientList, type Piece } from './ingredientList';
import type { MarkedWord } from './marks';
import { productFacts } from './productFacts';
import { meaningOf, useWordVersion } from './wordStore';
import { SourceRow } from './SourceRow';

/** So many stand open; the ones that decided a result are always among them. */
const FIRST = 10;
const FEW = 5;

/** Not in our list, but its meaning is known: an ingredient like the others, or no ingredient at all. */
function kindOf(raw: string) {
  const meaning = meaningOf(raw.replace(/\s+/gu, ' ').trim());
  return meaning?.known ? meaning.kind ?? null : null;
}

interface IngredientsProps {
  /** The text that was analysed. */
  text: string;
  mentions: AnalysisResponse['mentions'];
  /** What decided the results shown on this screen. */
  words: readonly MarkedWord[];
  record?: KnownProduct | null;
  /** The result is open because of words that were not recognised, so they are shown right away while they are few. */
  open?: boolean;
}

/**
 * What decided the answer first, a row each, then the rest side by side: a pack has fifteen of them and two matter. All of
 * them in their order, where they come from, and the label's own words are one tap away.
 */
export function Ingredients({ text, mentions, words, record = null, open = false }: IngredientsProps) {
  const { colors } = useTheme();
  const [all, setAll] = useState(false);
  const [unreadPressed, setUnreadPressed] = useState<boolean | null>(null);
  const told = useWordVersion();
  const { rows, traces, unread, elsewhere } = useMemo(() => ingredientList({ text, mentions, words, record, kindOf }),
    // Words are explained while the list is on the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mentions, record, text, words, told]);
  const facts = useMemo(() => productFacts({ mentions }), [mentions]);
  const raw = [record?.shown_text ?? record?.ingredients_text ?? text, ...(record?.pack_statements ?? [])].join('\n').trim();
  if (!raw) return null;

  const unreadOpen = unreadPressed ?? (open && unread.length <= FEW);
  const listed = rows.length > 0;
  const deciding = rows.filter(({ outcome }) => outcome);
  const others = rows.filter(({ outcome }) => !outcome);
  const few = others.slice(0, FIRST);
  // In brackets stands what a thing is made of; the short names leave it out, so there is more to see.
  const more = others.length > few.length || others.some(({ parts }) => parts.length > 0);
  const muted = [typography.note, { color: colors.muted }];
  const draw = (pieces: readonly Piece[], separator = '') => pieces.map(({ text: piece, outcome }, index) => (
    <Text key={index}>
      {index > 0 && separator}
      <Text
        style={outcome && [styles.word, outcome === 'NOT_SUITABLE' ? { color: colors.danger, textDecorationLine: 'underline' }
          : { color: fixed.ink, backgroundColor: fixed.yellow }]}
      >
        {piece}
      </Text>
    </Text>
  ));

  const printed = <Text testID="label-text" style={[typography.label, { color: colors.muted }]}>{raw}</Text>;
  const row = ({ text: name, outcome, parts }: (typeof rows)[number], index: number) => (
    <View
      key={name + index}
      testID="ingredient"
      accessible
      accessibilityLabel={[outcome && t(`outcome.${outcome}`), name, parts.map((part) => part.text).join('')].filter(Boolean).join('. ')}
      style={[styles.row, outcome ? [styles.deciding, { backgroundColor: outcome === 'NOT_SUITABLE' ? colors.dangerSoft : colors.cautionSoft }]
        : index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }]}
    >
      <View style={styles.fill}>
        <Text style={[typography.body, outcome && styles.word, { color: outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>{name}</Text>
        {parts.length > 0 && <Text style={muted}>{draw(parts)}</Text>}
      </View>
      {outcome && <OutcomeIcon outcome={outcome} size={24} />}
    </View>
  );

  return (
    <View testID="ingredients">
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[typography.section, { color: colors.text }]}>{t('product.text')}</Text>
        {listed && facts.length > 0 && <Text testID="product-facts" style={muted}>{facts.map(({ value, label }) => `${value} ${label}`).join(t('results.separator'))}</Text>}
      </View>
      {all ? rows.map(row) : (
        <>
          {deciding.map(row)}
          {few.length > 0 && (
            <View style={[styles.chips, deciding.length > 0 && styles.gap]}>
              {few.map(({ text: name, parts }, index) => (
                <View key={name + index} testID="ingredient" accessible accessibilityLabel={[name, parts.map((part) => part.text).join('')].filter(Boolean).join('. ')} style={[styles.chip, { backgroundColor: colors.soft }]}>
                  <Text style={[typography.note, { color: colors.text }]}>{name}</Text>
                </View>
              ))}
              {others.length > few.length && <Text style={[typography.note, styles.word, styles.count, { color: colors.muted }]}>+{others.length - few.length}</Text>}
            </View>
          )}
        </>
      )}
      {traces.length > 0 && <Text testID="traces" style={[typography.body, styles.gap, { color: colors.text }]}>{t('ingredients.traces')} {draw(traces, ', ')}</Text>}
      {elsewhere.length > 0 && <Text testID="elsewhere" style={[typography.body, styles.gap, { color: colors.text }]}>{t('product.elsewhere', { words: elsewhere.join(', ') })}</Text>}
      {(more || all) && <Button variant="text" align="start" expanded={all} label={all ? t('product.textLess') : t('ingredients.all', { count: rows.length })} onPress={() => setAll(!all)} />}
      {listed && unread.length > 0 && (
        <>
          <Button variant="text" align="start" expanded={unreadOpen} label={t('ingredients.unread', { count: unread.length })} onPress={() => setUnreadPressed(!unreadOpen)} />
          {unreadOpen && <Text testID="unread" style={muted}>{unread.join(t('results.separator'))}</Text>}
        </>
      )}
      {(listed || record) && <SourceRow record={record}>{listed && printed}</SourceRow>}
      {/* Nothing recognised: the words themselves are all there is to show. */}
      {!listed && printed}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 2 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: spacing.sm, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10 },
  deciding: { borderRadius: 14, paddingHorizontal: spacing.sm, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: 14, paddingHorizontal: spacing.sm, paddingVertical: 7, maxWidth: '100%' },
  count: { alignSelf: 'center', paddingHorizontal: 6 },
  word: { fontWeight: '700' },
  gap: { marginTop: spacing.xs },
});
