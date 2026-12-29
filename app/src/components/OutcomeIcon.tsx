import { memo } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import type { Outcome } from '../api/types';
import { fixed, useTheme } from '../theme';

const disc = require('../../assets/icons/outcome-disc.png');
const cross = require('../../assets/icons/outcome-cross.png');
const triangle = require('../../assets/icons/outcome-triangle.png');
const bang = require('../../assets/icons/outcome-bang.png');
const question = require('../../assets/icons/outcome-question.png');
const list = require('../../assets/icons/document.png');
const dash = require('../../assets/icons/outcome-dash.png');

interface OutcomeIconProps {
  outcome: Outcome;
  size?: number;
  /** On the result banner the surface already has the outcome's colour, so the icon is drawn in reverse. */
  onBanner?: boolean;
  /** The list was read and does not name it: a list instead of a question mark. The outcome beside it stays the same. */
  absent?: boolean;
}

/** Four different shapes, so an outcome never rests on colour. Decorative: the word is always next to it. */
export const OutcomeIcon = memo(function OutcomeIcon({ outcome, size = 22, onBanner = false, absent = false }: OutcomeIconProps) {
  const { colors } = useTheme();
  const { background, text } = colors.outcome[outcome];
  const layers: [ImageSourcePropType, string][] = {
    NOT_SUITABLE: [[disc, onBanner ? text : colors.danger], [cross, onBanner ? background : colors.paper]],
    CAUTION: [[triangle, onBanner ? text : fixed.yellow], [bang, onBanner ? background : fixed.ink]],
    UNVERIFIED: [[absent ? list : question, colors.text]],
    NO_ISSUE_FOUND: [[dash, colors.text]],
  }[outcome] as [ImageSourcePropType, string][];

  return (
    <View
      testID={`outcome-icon-${outcome}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      {layers.map(([source, tintColor], index) => (
        <Image key={index} accessible={false} fadeDuration={0} source={source} style={[styles.layer, { width: size, height: size, tintColor }]} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({ layer: { position: 'absolute' } });
