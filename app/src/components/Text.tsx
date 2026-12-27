import { StyleSheet, Text as NativeText, TextInput as NativeTextInput, useWindowDimensions, type StyleProp, type TextInputProps, type TextProps, type TextStyle } from 'react-native';
import type { Ref } from 'react';

/** Long Turkish words ("Doğrulanamadı", "Fenilketonüri") must fit one line; beyond this they break in the middle. */
const LETTERS_PER_LINE = 16;

/**
 * How far a text may grow with the phone's setting. Everything still more than doubles, but stops where a common word
 * would no longer fit the narrowest phone. A part without a size of its own follows the text around it.
 */
function useGrowth(style: StyleProp<TextStyle>, wanted: number | null | undefined): number | undefined {
  const { width } = useWindowDimensions();
  const size = StyleSheet.flatten(style)?.fontSize;
  if (!size) return wanted ?? undefined;
  const largest = (Math.min(width, 640) - 40) / (LETTERS_PER_LINE * 0.56);
  return Math.max(1, Math.min(wanted ?? Infinity, largest / size));
}

export function Text({ maxFontSizeMultiplier, ...props }: TextProps) {
  return <NativeText {...props} maxFontSizeMultiplier={useGrowth(props.style, maxFontSizeMultiplier)} />;
}

export function TextInput({ maxFontSizeMultiplier, ...props }: TextInputProps & { ref?: Ref<NativeTextInput> }) {
  return <NativeTextInput {...props} maxFontSizeMultiplier={useGrowth(props.style, maxFontSizeMultiplier)} />;
}
