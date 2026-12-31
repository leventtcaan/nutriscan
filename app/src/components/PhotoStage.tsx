import { memo, useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { Text } from './Text';
import type { Outcome } from '../api/types';
import { photoFrame, type Rect } from '../features/results/photoFrame';
import type { Box, Photo } from '../features/scan/types';
import { fixed, useReducedMotion } from '../theme';

export interface Mark {
  box: Box;
  outcome: Outcome;
  /** Short note such as "gluten". */
  tag: string | null;
  /** How many letters stand in the box, when all of them are known to. */
  letters?: number;
}

/** Letters are never this many times taller than wide; the rest is room for a box that sits a little off the word. */
const TALLEST = 4;
const SMALL = 24;

/**
 * The box as drawn. Round a tilted word the reader's box also covers the line under it, and on tight print the
 * margins of two marks would run into each other; the middle of the box is the word either way.
 */
export function markRect({ box, letters }: Pick<Mark, 'box' | 'letters'>, frame: Pick<Rect, 'width' | 'height'>) {
  const width = box.width * frame.width;
  const read = box.height * frame.height;
  const height = letters ? Math.min(read, Math.max((width / letters) * TALLEST, 10)) : read;
  const reach = Math.min(6, height * 0.2);
  // A space in print is about a quarter of the letters' height: a wider margin would cover the letters next to the word.
  const side = Math.min(4, height * 0.12);
  return {
    left: box.x * frame.width - side, top: box.y * frame.height + (read - height) / 2 - reach,
    width: width + 2 * side, height: height + 2 * reach,
  };
}

function MarkView({ mark, frame, delay, reduceMotion }: { mark: Mark; frame: Rect; delay: number; reduceMotion: boolean }) {
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 260, delay, easing: Easing.out(Easing.quad), useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, progress, reduceMotion]);

  const { outcome, tag } = mark;
  const refused = outcome === 'NOT_SUITABLE';
  const rect = markRect(mark, frame);
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1.25, 1] });

  return (
    <Animated.View
      testID={`mark-${outcome}`}
      style={[styles.mark, { ...rect, opacity: progress, transform: [{ scale }] }]}
    >
      <View style={[styles.fill, refused ? styles.refused : outcome === 'CAUTION' ? styles.caution : styles.open, rect.height < SMALL && styles.thin]} />
      {tag && (
        <View style={styles.tagPlace}>
          <View style={[styles.tag, { backgroundColor: refused ? fixed.mark : fixed.yellow }]}>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.tagText, { color: refused ? fixed.white : fixed.ink }]}>{tag}</Text>
          </View>
        </View>
      )}
    </Animated.View>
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
  fill: { flex: 1, borderRadius: 8 },
  refused: { borderWidth: 3, borderColor: fixed.mark, backgroundColor: '#E5341A26' },
  caution: { borderWidth: 3, borderColor: fixed.yellow, backgroundColor: '#FFD84A4D' },
  open: { borderWidth: 3, borderColor: '#868B96' },
  thin: { borderWidth: 2, borderRadius: 5 },
  // Wider than the mark, so the note of a short word is not broken to the width of that word.
  tagPlace: { position: 'absolute', bottom: '100%', left: -90, right: -90, alignItems: 'center', marginBottom: 3 },
  tag: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6 },
  tagText: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
});
