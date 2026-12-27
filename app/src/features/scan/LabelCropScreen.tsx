import { useRef, useState } from 'react';
import { Image, Modal, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { spacing, touchTarget, typography, useTheme } from '../../theme';

export type PhotoCrop = { originX: number; originY: number; width: number; height: number };
export type LabelPhoto = { uri: string; width: number; height: number };

const corners = [
  { key: 'topLeft', right: false, bottom: false },
  { key: 'topRight', right: true, bottom: false },
  { key: 'bottomLeft', right: false, bottom: true },
  { key: 'bottomRight', right: true, bottom: true },
] as const;
type Corner = typeof corners[number];
const HANDLE_SIZE = touchTarget.minWidth;
const directions = [
  { name: 'left', x: -1, y: 0 },
  { name: 'right', x: 1, y: 0 },
  { name: 'up', x: 0, y: -1 },
  { name: 'down', x: 0, y: 1 },
] as const;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function CropViewport({ photo, crop, onCrop }: {
  photo: LabelPhoto;
  crop: PhotoCrop | null;
  onCrop: (crop: PhotoCrop) => void;
}) {
  const [area, setArea] = useState({ width: 0, height: 0 });
  const drag = useRef<{ original: PhotoCrop; pageX: number; pageY: number; scale: number } | null>(null);
  const scale = Math.max(0, Math.min(
    (area.width - HANDLE_SIZE) / photo.width,
    (area.height - HANDLE_SIZE) / photo.height,
  ));
  const imageWidth = photo.width * scale;
  const imageHeight = photo.height * scale;
  const photoLeft = (area.width - imageWidth) / 2;
  const photoTop = (area.height - imageHeight) / 2;
  const selected = crop ?? { originX: 0, originY: 0, width: photo.width, height: photo.height };
  const left = selected.originX * scale;
  const top = selected.originY * scale;
  const width = selected.width * scale;
  const height = selected.height * scale;

  function resize(corner: Corner, original: PhotoCrop, dx: number, dy: number, dragScale: number) {
    const right = original.originX + original.width;
    const bottom = original.originY + original.height;
    const minWidth = Math.min(photo.width, Math.ceil(HANDLE_SIZE / dragScale));
    const minHeight = Math.min(photo.height, Math.ceil(HANDLE_SIZE / dragScale));
    const originX = corner.right ? original.originX : clamp(original.originX + dx, 0, right - minWidth);
    const originY = corner.bottom ? original.originY : clamp(original.originY + dy, 0, bottom - minHeight);
    const endX = corner.right ? clamp(right + dx, originX + minWidth, photo.width) : right;
    const endY = corner.bottom ? clamp(bottom + dy, originY + minHeight, photo.height) : bottom;
    onCrop({ originX, originY, width: endX - originX, height: endY - originY });
  }

  function move(corner: Corner, { nativeEvent }: GestureResponderEvent) {
    const gesture = drag.current;
    if (!gesture) return;
    const dx = Math.round((nativeEvent.pageX - gesture.pageX) / gesture.scale);
    const dy = Math.round((nativeEvent.pageY - gesture.pageY) / gesture.scale);
    if (Number.isFinite(dx) && Number.isFinite(dy)) resize(corner, gesture.original, dx, dy, gesture.scale);
  }

  return (
    <View testID="ocr-preview-layout" style={styles.viewport} onLayout={({ nativeEvent }) => setArea(nativeEvent.layout)}>
      <View pointerEvents="none" style={[styles.imageFrame, {
        left: photoLeft, top: photoTop, width: imageWidth, height: imageHeight,
      }]}>
        <Image
          testID="ocr-photo"
          accessibilityRole="image"
          accessibilityLabel={t('ocr.preview')}
          source={{ uri: photo.uri }}
          resizeMode="stretch"
          style={styles.image}
        />
        <View style={[styles.dim, { top: 0, left: 0, right: 0, height: top }]} />
        <View style={[styles.dim, { top: top + height, left: 0, right: 0, bottom: 0 }]} />
        <View style={[styles.dim, { top, left: 0, width: left, height }]} />
        <View style={[styles.dim, { top, left: left + width, right: 0, height }]} />
        <View style={[styles.selection, { left, top, width, height }]} />
      </View>
      {scale > 0 && corners.map((corner) => (
        <View
          key={corner.key}
          testID={`ocr-crop-${corner.key}`}
          accessible
          accessibilityLabel={t(`ocr.corner.${corner.key}`)}
          accessibilityActions={directions.map(({ name }) => ({ name, label: t(`ocr.move.${name}`) }))}
          onAccessibilityAction={({ nativeEvent }) => {
            const direction = directions.find(({ name }) => name === nativeEvent.actionName);
            if (direction) {
              const step = Math.max(1, Math.round(spacing.sm / scale));
              resize(corner, selected, direction.x * step, direction.y * step, scale);
            }
          }}
          style={[styles.handle, {
            left: photoLeft + left + (corner.right ? width : 0) - HANDLE_SIZE / 2,
            top: photoTop + top + (corner.bottom ? height : 0) - HANDLE_SIZE / 2,
          }]}
          onStartShouldSetResponder={() => true}
          onResponderGrant={({ nativeEvent }) => {
            drag.current = { original: selected, pageX: nativeEvent.pageX, pageY: nativeEvent.pageY, scale };
          }}
          onResponderMove={(event) => move(corner, event)}
          onResponderRelease={(event) => {
            move(corner, event);
            drag.current = null;
          }}
          onResponderTerminate={() => { drag.current = null; }}
          onResponderTerminationRequest={() => false}
        >
          <View pointerEvents="none" style={styles.grip} />
        </View>
      ))}
    </View>
  );
}

export function LabelCropScreen({ photo, crop, onCrop, onReset, onClose, onRetake, onRead }: {
  photo: LabelPhoto;
  crop: PhotoCrop | null;
  onCrop: (crop: PhotoCrop) => void;
  onReset: () => void;
  onClose: () => void;
  onRetake: () => void;
  onRead: () => void;
}) {
  const { colors } = useTheme();
  const note = [typography.note, { color: colors.muted }];
  return (
    <Modal visible presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView testID="ocr-crop-screen" style={[styles.screen, { backgroundColor: colors.paper }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('ocr.cropTitle')}</Text>
          <Button label={t('common.cancel')} variant="text" onPress={onClose} />
        </View>
        <Text style={[note, styles.hint]}>{t('ocr.cropHint')}</Text>
        <CropViewport photo={photo} crop={crop} onCrop={onCrop} />
        <View style={styles.footer}>
          <Text style={note}>{t('ocr.sendDisclosure')}</Text>
          <Button label={t('ocr.readPhoto')} onPress={onRead} />
          <View style={styles.secondaryActions}>
            <Button label={t('ocr.retry')} variant="text" onPress={onRetake} />
            {crop && <Button label={t('ocr.resetCrop')} variant="text" onPress={onReset} />}
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs, paddingHorizontal: spacing.md },
  hint: { marginHorizontal: spacing.md, marginBottom: spacing.xs },
  viewport: { flex: 1 },
  imageFrame: { position: 'absolute', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  dim: { position: 'absolute', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  selection: { position: 'absolute', borderWidth: 2, borderColor: '#fff' },
  handle: { position: 'absolute', width: HANDLE_SIZE, height: HANDLE_SIZE, alignItems: 'center', justifyContent: 'center' },
  grip: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#25231F', backgroundColor: '#fff' },
  footer: { padding: spacing.md, gap: spacing.xs },
  secondaryActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.xs },
});
