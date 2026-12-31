import { useEffect, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useReducedMotion } from '../../theme';
import { camera } from './look';

const SIZE = 76;

/** Where the camera was told to look. Give it another `key` for every tap. */
export function FocusRing({ x, y }: { x: number; y: number }) {
  const still = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const steps = Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: still ? 0 : 180, useNativeDriver: true }),
      Animated.delay(700),
      Animated.timing(progress, { toValue: 2, duration: still ? 0 : 220, useNativeDriver: true }),
    ]);
    steps.start();
    return () => steps.stop();
  }, [progress, still]);

  return (
    <Animated.View testID="focus-ring" pointerEvents="none"
      style={[styles.ring, {
        left: `${x * 100}%`, top: `${y * 100}%`,
        opacity: progress.interpolate({ inputRange: [0, 1, 2], outputRange: [0.4, 1, 0] }),
        transform: [{ scale: progress.interpolate({ inputRange: [0, 1, 2], outputRange: [1.4, 1, 1] }) }],
      }]}
    />
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', width: SIZE, height: SIZE, marginLeft: -SIZE / 2, marginTop: -SIZE / 2, borderRadius: 14, borderWidth: 2, borderColor: camera.yellow },
});
