import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { fixed, typography } from '../../theme';
import { type NotebookWord, snippet } from './notebookModel';

/** A piece cut from the label, held with tape. Decorative: the button around it is read out. */
export const Clipping = memo(function Clipping({ word, large = false }: { word: NotebookWord; large?: boolean }) {
  const piece = word.products
    .flatMap(({ ingredientsText }) => [word.name, ...word.spellings].map((name) => snippet(ingredientsText, name)))
    .find(Boolean) ?? { before: '', word: word.name, after: '' };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.paper, large && styles.large]}>
      <View style={styles.tape} />
      <Text maxFontSizeMultiplier={1.6} numberOfLines={large ? 3 : 2} style={[typography.label, styles.text, large && styles.textLarge]}>
        {piece.before}<Text style={styles.word}>{piece.word}</Text>{piece.after}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  paper: {
    minHeight: 76, justifyContent: 'center', backgroundColor: '#F3EBDD', paddingHorizontal: 10, paddingVertical: 12,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
  large: { minHeight: 130, paddingHorizontal: 18 },
  tape: { position: 'absolute', top: -9, alignSelf: 'center', width: 52, height: 18, backgroundColor: '#FFD84ABF', transform: [{ rotate: '-3deg' }] },
  text: { color: fixed.ink, fontSize: 19, lineHeight: 25, textAlign: 'center' },
  textLarge: { fontSize: 30, lineHeight: 39 },
  word: { backgroundColor: fixed.yellow, fontWeight: '700' },
});
