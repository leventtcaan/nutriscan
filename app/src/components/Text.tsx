import { StyleSheet, Text as NativeText, TextInput as NativeTextInput, useWindowDimensions, type StyleProp, type TextInputProps, type TextProps, type TextStyle } from 'react-native';
import type { Ref } from 'react';

const LETTER_WIDTH = 0.56;

/** Long Turkish words ("Doğrulanamadı", "Fenilketonüri") must fit one line; beyond this they break in the middle. */
const LETTERS_PER_LINE = 16;
const HEADING = 30;

/**
 * How far a text may grow with the phone's setting. Everything still more than doubles, but stops where a common word
 * would no longer fit the narrowest phone. A part without a size of its own follows the text around it.
 */
function useGrowth(style: StyleProp<TextStyle>, wanted: number | null | undefined, content?: unknown): number | undefined {
  const { width } = useWindowDimensions();
  const size = StyleSheet.flatten(style)?.fontSize;
  if (!size) return wanted ?? undefined;
  let letters = LETTERS_PER_LINE;
  if (size >= HEADING && typeof content === 'string') {
    // A heading starts large, so it is measured by its own words: "Dolap" has room that "Fenilketonüri" has not.
    letters = Math.min(letters, Math.max(9, ...content.split(/\s+/u).map((word) => word.length)));
  }
  const largest = (Math.min(width, 640) - 40) / (letters * LETTER_WIDTH);
  return Math.max(1, Math.min(wanted ?? Infinity, largest / size));
}

export function Text({ maxFontSizeMultiplier, ...props }: TextProps) {
  return <NativeText {...props} maxFontSizeMultiplier={useGrowth(props.style, maxFontSizeMultiplier, props.children)} />;
}

export function TextInput({ maxFontSizeMultiplier, ...props }: TextInputProps & { ref?: Ref<NativeTextInput> }) {
  return <NativeTextInput {...props} maxFontSizeMultiplier={useGrowth(props.style, maxFontSizeMultiplier)} />;
}
