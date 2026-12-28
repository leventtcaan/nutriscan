import { StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { fixed, spacing, typography, useTheme } from '../../theme';
import { type NotebookWord, snippet } from './notebookModel';

/** How the word stands on one of the labels. Decorative: the page around it says the same. */
export function LabelQuote({ word }: { word: NotebookWord }) {
  const { colors } = useTheme();
  const piece = word.products
    .flatMap(({ ingredientsText }) => [word.name, ...word.spellings].map((name) => snippet(ingredientsText, name)))
    .find(Boolean);
  if (!piece) return null;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.box, { backgroundColor: colors.soft }]}>
      <Text maxFontSizeMultiplier={1.8} numberOfLines={3} style={[typography.label, { color: colors.muted }]}>
        {piece.before}<Text style={styles.word}>{piece.word}</Text>{piece.after}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 14, padding: spacing.md, marginTop: spacing.md },
  word: { backgroundColor: fixed.yellow, color: fixed.ink, fontWeight: '700' },
});
