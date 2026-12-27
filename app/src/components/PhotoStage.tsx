import { memo, useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { Text } from './Text';
import type { Outcome } from '../api/types';
import { photoFrame, type Rect } from '../features/results/photoFrame';
import type { Box, Photo } from '../features/scan/types';
import { fixed, typography, useReducedMotion } from '../theme';

export interface Mark {
  box: Box;
  outcome: Outcome;
  /** Short handwritten note such as "gluten". */
  tag: string | null;
}

const pens = [
  { ratio: 2, source: require('../../assets/icons/pen-short.png') },
  { ratio: 3.6, source: require('../../assets/icons/pen-medium.png') },
  { ratio: 6, source: require('../../assets/icons/pen-long.png') },
];

function MarkView({ mark, frame, delay, reduceMotion }: { mark: Mark; frame: Rect; delay: number; reduceMotion: boolean }) {
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 550, delay, easing: Easing.out(Easing.quad), useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, progress, reduceMotion]);

  const { box, outcome, tag } = mark;
  const word = { width: box.width * frame.width, height: box.height * frame.height };
  const pen = outcome === 'NOT_SUITABLE';
  const reach = pen ? { x: 14 + word.width * 0.03, y: 8 + word.height * 0.18 } : { x: 5, y: 3 };
  const width = word.width + 2 * reach.x;
  const height = word.height + 2 * reach.y;
  const source = pens.reduce((best, item) => (
    Math.abs(item.ratio - width / height) < Math.abs(best.ratio - width / height) ? item : best
  )).source;
  const slide = progress.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] });
  const counter = progress.interpolate({ inputRange: [0, 1], outputRange: [width, 0] });

  return (
    <View testID={`mark-${outcome}`} style={[styles.mark, { left: box.x * frame.width - reach.x, top: box.y * frame.height - reach.y, width, height }]}>
      {/* Two opposite moves uncover the mark from left to right, the way a pen would draw it. */}
      <Animated.View style={[styles.clip, { transform: [{ translateX: slide }] }]}>
        <Animated.View style={{ width, height, transform: [{ translateX: counter }] }}>
          {pen && <Image fadeDuration={0} source={source} resizeMode="stretch" style={{ width, height }} />}
          {outcome === 'CAUTION' && <View style={[styles.fill, styles.highlight]} />}
          {outcome === 'UNVERIFIED' && <View style={[styles.fill, styles.dashed]} />}
        </Animated.View>
      </Animated.View>
      {tag && (
        <Animated.View style={[styles.tag, pen ? styles.penTag : styles.highlightTag, { opacity: progress }]}>
          <Text allowFontScaling={false} style={[typography.handwriting, { color: pen ? fixed.white : fixed.ink }]}>{tag}</Text>
        </Animated.View>
      )}
    </View>
  );
}

interface PhotoStageProps {
  photo: Photo;
  /** Bundled image shown instead of `photo.uri`. */
  source?: ImageSourcePropType;
  width: number;
  height: number;
  top?: number;
  bottom?: number;
  focus: readonly Box[];
  marks?: readonly Mark[];
  lineHeight?: number;
  dimmed?: boolean;
  accessibilityLabel: string;
}

// Lets the next screen start from where the last one left the photo, so it reads as one camera move.
let last: { uri: string; frame: Rect } | null = null;

/** The label photo, zoomed to what matters, with the marks drawn on it. */
export const PhotoStage = memo(function PhotoStage({
  photo, source, width, height, top = 0, bottom = 0, focus, marks = [], lineHeight, dimmed = false, accessibilityLabel,
}: PhotoStageProps) {
  const reduceMotion = useReducedMotion();
  const frame = useMemo(
    () => photoFrame({ photo, viewport: { width, height }, focus, top, bottom, lineHeight }),
    [photo, width, height, focus, top, bottom, lineHeight],
  );
  const start = useMemo(
    () => (last?.uri === photo.uri ? last.frame : photoFrame({ photo, viewport: { width, height }, focus: [] })),
    // `last` is read when the target frame changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [frame],
  );
  const progress = useMemo(() => new Animated.Value(0), [frame]);

  useEffect(() => {
    last = { uri: photo.uri, frame };
    if (reduceMotion) {
      progress.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 700, easing: Easing.bezier(0.3, 0.8, 0.3, 1), useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [frame, photo.uri, progress, reduceMotion]);

  // The photo is laid out at its zoomed size and only animated from the previous one: scaling a small layout up would
  // show a blurred, downsampled image.
  const move = (from: number, to: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={[styles.stage, { width, height }]}
    >
      <Animated.View
        style={{
          position: 'absolute', left: frame.x, top: frame.y, width: frame.width, height: frame.height, transformOrigin: 'top left',
          transform: reduceMotion ? undefined : [
            { translateX: move(start.x - frame.x, 0) }, { translateY: move(start.y - frame.y, 0) }, { scale: move(start.width / frame.width, 1) },
          ],
        }}
      >
        <Image
          fadeDuration={0}
          source={source ?? { uri: photo.uri }}
          resizeMode="stretch"
          style={{ width: frame.width, height: frame.height, opacity: dimmed ? 0.55 : 1 }}
        />
        {marks.map((mark, index) => (
          <MarkView
            key={`${mark.outcome}-${mark.box.x}-${mark.box.y}`}
            mark={mark}
            frame={frame}
            delay={350 + index * 180}
            reduceMotion={reduceMotion}
          />
        ))}
      </Animated.View>
      {/* Keeps the clock and the buttons readable on a white pack. */}
      <View pointerEvents="none" style={[styles.shade, { height: top + 44 }]} />
    </View>
  );
});

const styles = StyleSheet.create({
  stage: { position: 'absolute', left: 0, top: 0, overflow: 'hidden', backgroundColor: fixed.night },
  shade: { position: 'absolute', left: 0, right: 0, top: 0, experimental_backgroundImage: 'linear-gradient(#000000A6, #00000000)' },
  mark: { position: 'absolute' },
  clip: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  fill: { flex: 1, borderRadius: 5 },
  highlight: { backgroundColor: '#FFE22E', opacity: 0.48 },
  dashed: { borderWidth: 2.5, borderStyle: 'dashed', borderColor: fixed.violet },
  tag: { position: 'absolute', bottom: '100%', alignSelf: 'center', paddingHorizontal: 9, borderRadius: 3, marginBottom: -7 },
  penTag: { backgroundColor: fixed.pen, transform: [{ rotate: '-4deg' }] },
  highlightTag: { backgroundColor: fixed.yellow, transform: [{ rotate: '-3deg' }], marginBottom: 1 },
});
