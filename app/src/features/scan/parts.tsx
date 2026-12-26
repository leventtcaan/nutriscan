import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { camera, usePaper } from './look';

export const icons = {
  close: require('./assets/close.png'),
  eye: require('./assets/eye.png'),
  gallery: require('./assets/gallery.png'),
  keyboard: require('./assets/keyboard.png'),
  light: require('./assets/light.png'),
  turn: require('./assets/turn.png'),
};

interface RoundButtonProps {
  icon: keyof typeof icons;
  label: string;
  onPress: () => void;
  selected?: boolean;
  size?: number;
}

/** Icon button that sits on the photo. */
export function RoundButton({ icon, label, onPress, selected, size = 44 }: RoundButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: selected ? camera.yellow : camera.overPhoto },
        pressed && styles.dimmed,
      ]}
    >
      <Image source={icons[icon]} style={[styles.icon, { tintColor: selected ? camera.ink : camera.white }]} />
    </Pressable>
  );
}

interface ActionProps {
  label: string;
  onPress: () => void;
}

export function MainAction({ label, onPress }: ActionProps) {
  const paper = usePaper();
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.main, { backgroundColor: paper.accent }, pressed && styles.pressed]}
    >
      <Text style={[styles.mainLabel, { color: paper.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

export function QuietAction({ label, onPress, onPhoto = false }: ActionProps & { onPhoto?: boolean }) {
  const paper = usePaper();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.quiet, pressed && styles.dimmed]}>
      <Text style={[styles.quietLabel, { color: onPhoto ? camera.white : paper.accent }]}>{label}</Text>
    </Pressable>
  );
}

/** Panel at the bottom that explains what went wrong and what to do next. */
export function Notice({ icon, title, body, children }: {
  icon: keyof typeof icons; title: string; body: string; children: ReactNode;
}) {
  const paper = usePaper();
  const { bottom } = useSafeAreaInsets();
  return (
    <View accessibilityViewIsModal style={[styles.notice, { backgroundColor: paper.paper, paddingBottom: Math.max(bottom, 16) }]}>
      <Image source={icons[icon]} style={[styles.noticeIcon, { tintColor: paper.accent }]} />
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.noticeTitle, { color: paper.text }]}>{title}</Text>
      <Text style={[styles.body, styles.centered, { color: paper.muted }]}>{body}</Text>
      <View style={styles.actions}>{children}</View>
    </View>
  );
}

export const styles = StyleSheet.create({
  round: { alignItems: 'center', justifyContent: 'center' },
  icon: { width: 24, height: 24 },
  main: { minHeight: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  mainLabel: { fontSize: 18, lineHeight: 23, fontWeight: '700', textAlign: 'center' },
  quiet: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  quietLabel: { fontSize: 17, lineHeight: 23, fontWeight: '700', textAlign: 'center' },
  pressed: { transform: [{ scale: 0.97 }] },
  dimmed: { opacity: 0.6 },
  notice: {
    position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingTop: 24, paddingHorizontal: 24, alignItems: 'center', gap: 6,
  },
  noticeIcon: { width: 34, height: 34 },
  noticeTitle: { fontSize: 26, lineHeight: 30, fontWeight: '800', letterSpacing: -0.4, textAlign: 'center' },
  body: { fontSize: 17, lineHeight: 23 },
  centered: { textAlign: 'center' },
  actions: { alignSelf: 'stretch', marginTop: 12 },
});
