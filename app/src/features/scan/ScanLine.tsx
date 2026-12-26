import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, type LayoutChangeEvent } from 'react-native';
import { useReducedMotion } from '../../theme';
import { camera } from './look';

/** Marker stroke that moves over the photo while it is read. Runs on the native driver, so reading cannot make it stutter. */
export function ScanLine() {
  const still = useReducedMotion();
  const [height, setHeight] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (still || !height) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(progress, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [height, progress, still]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [height * 0.15, height * 0.8] });
  return (
    <Animated.View pointerEvents="none" style={StyleSheet.absoluteFill}
      onLayout={(event: LayoutChangeEvent) => setHeight(event.nativeEvent.layout.height)}
    >
      {!still && height > 0 && <Animated.View style={[styles.line, { transform: [{ translateY }] }]} />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: { height: 26, marginHorizontal: 14, borderRadius: 6, backgroundColor: camera.yellow, opacity: 0.45 },
});
