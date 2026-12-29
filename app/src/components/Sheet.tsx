import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View, type ColorValue } from 'react-native';
import { useReducedMotion, useTheme } from '../theme';

/** The panel under the photo. */
export function Sheet({ children, height, background }: { children: ReactNode; height: number; background?: ColorValue }) {
  const { colors } = useTheme();
  const surface = background ?? colors.paper;
  const reduceMotion = useReducedMotion();
  const offset = useRef(new Animated.Value(reduceMotion ? 0 : 60)).current;

  useEffect(() => {
    if (reduceMotion) {
      offset.setValue(0);
      return undefined;
    }
    const animation = Animated.timing(offset, { toValue: 0, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [offset, reduceMotion]);

  return (
    <Animated.View style={[styles.sheet, { height, backgroundColor: surface, transform: [{ translateY: offset }] }]}>
      <View style={[styles.handle, { backgroundColor: colors.line }]} />
      {children}
      {/* Covers the gap below while the panel slides up. */}
      <View style={[styles.skirt, { backgroundColor: surface }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  handle: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginTop: 9, marginBottom: 8 },
  skirt: { position: 'absolute', left: 0, right: 0, bottom: -60, height: 60 },
});
