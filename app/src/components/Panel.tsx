import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { spacing, useReducedMotion, useTheme } from '../theme';

/** A white card on the grey page. `order`: the cards come in one after the other, the answer first. */
export function Panel({ children, order = 0, testID, style }: { children: ReactNode; order?: number; testID?: string; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const shown = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) {
      shown.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(shown, { toValue: 1, duration: 320, delay: order * 55, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [order, reduceMotion, shown]);
  return (
    <Animated.View style={{ opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>
      <View testID={testID} style={[styles.panel, { backgroundColor: colors.paper }, style]}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: 24, padding: spacing.md, marginBottom: spacing.sm, overflow: 'hidden' },
});
