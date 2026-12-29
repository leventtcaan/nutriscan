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

/** So many rows stand open; the ones that decided a result are always among them. */
const FIRST = 6;
const FEW = 5;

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
 * The ingredients as a list, whatever the text looked like. The label's own words, with all their line breaks and
 * misread letters, are one tap away.
 */
export function Ingredients({ text, mentions, words, record = null, open = false }: IngredientsProps) {
  const { colors } = useTheme();
  const [all, setAll] = useState(false);
  const [unreadPressed, setUnreadPressed] = useState<boolean | null>(null);
  const [rawOpen, setRawOpen] = useState(false);
  const { rows, traces, unread, elsewhere } = useMemo(() => ingredientList({ text, mentions, words, record }), [mentions, record, text, words]);
  const raw = [record?.shown_text ?? record?.ingredients_text ?? text, ...(record?.pack_statements ?? [])].join('\n').trim();
  if (!raw) return null;

  const unreadOpen = unreadPressed ?? (open && unread.length <= FEW);
  const listed = rows.length > 0;
  const long = rows.length > FIRST + 1;
  const shown = long && !all ? rows.filter(({ outcome }, index) => index < FIRST || outcome) : rows;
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

  return (
    <View testID="ingredients" style={styles.box}>
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('product.text')}</Text>
      {shown.map(({ text: name, outcome, parts }, index) => (
        <View
          key={name + index}
          testID="ingredient"
          accessible
          accessibilityLabel={[outcome && t(`outcome.${outcome}`), name, parts.map((part) => part.text).join('')].filter(Boolean).join('. ')}
          style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }]}
        >
          <View style={styles.fill}>
            <Text style={[typography.body, outcome && styles.word, { color: outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>{name}</Text>
            {parts.length > 0 && <Text style={muted}>{draw(parts)}</Text>}
          </View>
          {outcome && <OutcomeIcon outcome={outcome} size={24} />}
        </View>
      ))}
      {long && <Button variant="text" align="start" expanded={all} label={all ? t('product.textLess') : t('ingredients.all', { count: rows.length })} onPress={() => setAll(!all)} />}
      {traces.length > 0 && <Text testID="traces" style={[typography.body, styles.gap, { color: colors.text }]}>{t('ingredients.traces')} {draw(traces, ', ')}</Text>}
      {elsewhere.length > 0 && <Text testID="elsewhere" style={[typography.body, styles.gap, { color: colors.text }]}>{t('product.elsewhere', { words: elsewhere.join(', ') })}</Text>}
      {listed && unread.length > 0 && (
        <>
          <Button variant="text" align="start" expanded={unreadOpen} label={t('ingredients.unread', { count: unread.length })} onPress={() => setUnreadPressed(!unreadOpen)} />
          {unreadOpen && <Text testID="unread" style={muted}>{unread.join(t('results.separator'))}</Text>}
        </>
      )}
      {listed && <Button variant="text" align="start" expanded={rawOpen} label={t('ingredients.raw')} onPress={() => setRawOpen(!rawOpen)} />}
      {/* Nothing recognised: the words themselves are all there is to show. */}
      {(rawOpen || !listed) && <Text testID="label-text" style={[typography.label, { color: colors.muted }]}>{raw}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: spacing.md },
  fill: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10 },
  word: { fontWeight: '700' },
  gap: { marginTop: spacing.sm },
});
