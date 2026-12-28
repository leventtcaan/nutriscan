import { memo } from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import { fixed, useTheme } from '../theme';

const label = require('../../assets/conditions/label.png');
// The list of conditions comes from the service; one without a drawing gets the general one.
const drawings: Record<string, ImageSourcePropType> = {
  colyak: require('../../assets/conditions/colyak.png'),
  laktoz_intoleransi: require('../../assets/conditions/laktoz_intoleransi.png'),
  diyabet: require('../../assets/conditions/diyabet.png'),
  hipertansiyon: require('../../assets/conditions/hipertansiyon.png'),
  kronik_bobrek: require('../../assets/conditions/kronik_bobrek.png'),
  sulfit_hassasiyeti: require('../../assets/conditions/sulfit_hassasiyeti.png'),
  fenilketonuri: require('../../assets/conditions/fenilketonuri.png'),
};

export const ConditionImage = memo(function ConditionImage({ conditionId, size, plain = false }: {
  conditionId: string;
  size: number;
  /** On a surface that stays light in both themes. */
  plain?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image accessible={false} fadeDuration={0} source={drawings[conditionId] ?? label} style={{ width: size, height: size, tintColor: plain ? fixed.brand : colors.accent }} />
    </View>
  );
});
