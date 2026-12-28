import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import type { Outcome } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { PhotoStage, type Mark } from '../../components/PhotoStage';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { fixed, spacing, typography, useReducedMotion, useTheme } from '../../theme';

export interface SceneProps {
  width: number;
  height: number;
  /** A scene plays when its page comes on screen; with reduced motion it shows its last picture at once. */
  active: boolean;
}

/** Fades and lifts its content in, once, when the page is shown. */
function Rise({ active, delay, children }: { active: boolean; delay: number; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion || !active) {
      progress.setValue(reduceMotion ? 1 : 0);
      return undefined;
    }
    const animation = Animated.timing(progress, { toValue: 1, duration: 420, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [active, delay, progress, reduceMotion]);
  return (
    <Animated.View style={{ opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

// The example pack. Its boxes were measured on this picture, and its answers are the ones the service gives for its text.
const source = require('../../../assets/photos/biscuit.jpg');
const photo = { uri: 'welcome', width: 1024, height: 2216 };
const box = (x: number, y: number, width: number, height: number) => ({
  x: x / photo.width, y: y / photo.height, width: width / photo.width, height: height / photo.height,
});
const marks: Mark[] = [
  { box: box(394, 584, 232, 58), outcome: 'NOT_SUITABLE', tag: t('mark.colyak') },
  { box: box(344, 750, 64, 52), outcome: 'CAUTION', tag: t('mark.laktoz_intoleransi') },
];
const focus = [box(196, 584, 656, 222)];
const noMarks: Mark[] = [];
const SCAN_MS = 1500;

/** A line passes over the pack, then the words that matter are marked. */
export function ScanScene({ width, height, active }: SceneProps) {
  const reduceMotion = useReducedMotion();
  const line = useRef(new Animated.Value(0)).current;
  const [read, setRead] = useState(false);
  useEffect(() => {
    if (reduceMotion || !active) {
      setRead(reduceMotion);
      return undefined;
    }
    setRead(false);
    line.setValue(0);
    const animation = Animated.timing(line, { toValue: 1, duration: SCAN_MS, delay: 500, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    animation.start(({ finished }) => { if (finished) setRead(true); });
    return () => animation.stop();
  }, [active, line, reduceMotion]);

  return (
    <View style={[styles.pack, { width, height }]}>
      <PhotoStage
        photo={photo}
        source={source}
        width={width}
        height={height}
        focus={focus}
        marks={read ? marks : noMarks}
        lineHeight={400}
        accessibilityLabel={t('welcome.photo')}
      />
      {!read && !reduceMotion && (
        <Animated.View
          pointerEvents="none"
          style={[styles.scan, {
            opacity: line.interpolate({ inputRange: [0, 0.08, 0.92, 1], outputRange: [0, 1, 1, 0] }),
            transform: [{ translateY: line.interpolate({ inputRange: [0, 1], outputRange: [height * 0.12, height * 0.88] }) }],
          }]}
        />
      )}
    </View>
  );
}

const family: { name: string; color: string; about: string; outcome: Outcome }[] = [
  { name: t('welcome.person1'), color: '#F6B8C6', about: t('welcome.about1'), outcome: 'NOT_SUITABLE' },
  { name: t('welcome.person2'), color: '#A9D3F5', about: t('welcome.about2'), outcome: 'CAUTION' },
  { name: t('welcome.person3'), color: '#BFE3B4', about: t('welcome.about3'), outcome: 'UNVERIFIED' },
];

/** The same pack, one answer for each person at home. */
export function FamilyScene({ active }: SceneProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.cards}>
      {family.map((person, index) => (
        <Rise key={person.name} active={active} delay={250 + index * 350}>
          <View accessible style={[styles.card, styles.person, { backgroundColor: colors.paper }]}>
            <Avatar person={person} size={48} />
            <View style={styles.fill}>
              <Text maxFontSizeMultiplier={1.3} style={[typography.heading, { color: colors.text }]}>{person.name}</Text>
              <Text maxFontSizeMultiplier={1.3} style={[typography.note, { color: colors.muted }]}>{person.about}</Text>
              <View style={styles.answer}>
                <OutcomeIcon outcome={person.outcome} size={20} />
                <Text maxFontSizeMultiplier={1.3} style={[typography.body, styles.strong, { color: person.outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>
                  {t(`outcome.${person.outcome}`)}
                </Text>
              </View>
            </View>
          </View>
        </Rise>
      ))}
    </View>
  );
}

const words = [1, 2, 3].map((place) => ({
  printed: t(`welcome.word${place}` as 'welcome.word1'), meaning: t(`welcome.meaning${place}` as 'welcome.meaning1'),
}));

/** Words from a foreign pack, each followed by what it is. The last one stays unknown, and says so. */
export function WordScene({ active }: SceneProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.cards}>
      {words.map(({ printed, meaning }, index) => (
        <Rise key={printed} active={active} delay={250 + index * 450}>
          <View accessible style={[styles.card, { backgroundColor: colors.paper }]}>
            <Text maxFontSizeMultiplier={1.3} style={[typography.note, { color: colors.muted }]}>{printed}</Text>
            <Text maxFontSizeMultiplier={1.3} style={[typography.section, { color: colors.text }]}>{meaning}</Text>
          </View>
        </Rise>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 1 },
  strong: { fontWeight: '700', flexShrink: 1 },
  pack: { borderRadius: 28, overflow: 'hidden', backgroundColor: fixed.night },
  scan: { position: 'absolute', left: 14, right: 14, top: 0, height: 4, borderRadius: 2, backgroundColor: fixed.white, boxShadow: '0 0 18px 6px #FFFFFF99' },
  cards: { flex: 1, justifyContent: 'center', gap: spacing.sm },
  card: { borderRadius: 22, paddingHorizontal: spacing.md, paddingVertical: 14, gap: 2 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
});
