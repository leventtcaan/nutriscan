import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { canReadLabels, cancelReading } from '../../../modules/label-ocr';
import { cloudOcrAvailable, scanGoogleLabel } from './googleScan';
import { LabelCropScreen, type PhotoCrop } from './LabelCropScreen';
import { forgetScanPhoto } from './scanFiles';
import { camera as look } from './look';
import { MainAction, Notice, QuietAction, RoundButton } from './parts';
import { PermissionScreen } from './PermissionScreen';
import { nextSample } from './samples';
import { scanLabel, scanTable, type TableValue } from './scanLabel';
import { ScanLine } from './ScanLine';
import { strings } from './strings';
import type { LabelNutrient, Photo, ScanResult } from './types';

type Problem = 'no_value' | 'unreadable' | 'no_ingredients' | 'failed' | 'unavailable';
type Phase = { is: 'aiming' } | { is: 'reading'; photo: string | null } | { is: 'crop'; photo: Photo }
  | { is: 'problem'; problem: Problem; photo: string | null };

const PROBLEMS = {
  unreadable: { icon: 'eye', title: strings.blurryTitle, body: strings.blurryBody },
  no_ingredients: { icon: 'turn', title: strings.otherSideTitle, body: strings.otherSideBody },
  no_value: { icon: 'turn', title: strings.noValueTitle, body: strings.noValueBody },
  failed: { icon: 'eye', title: strings.failedTitle, body: strings.failedBody },
  unavailable: { icon: 'keyboard', title: strings.unavailableTitle, body: strings.unavailableBody },
} as const;

interface CameraScreenProps {
  /** Only a label that was read; every other outcome is handled on this screen. */
  onScanned: (result: ScanResult) => void;
  onWrite: () => void;
  onClose: () => void;
  /** Products looked at before this one; seeing the number is what tells people the last one is not lost. */
  kept?: number;
  /** Looks for this number in the nutrition table instead of reading the ingredients. */
  table?: { field: LabelNutrient; onRead: (found: TableValue) => void };
}

export function CameraScreen({ onScanned, onWrite, onClose, kept = 0, table }: CameraScreenProps) {
  const [permission, requestPermission, refreshPermission] = useCameraPermissions();
  const usesCloudOcr = cloudOcrAvailable && !table;
  const [phase, setPhase] = useState<Phase>(
    (canReadLabels || usesCloudOcr) ? { is: 'aiming' } : { is: 'problem', problem: 'unavailable', photo: null },
  );
  const [crop, setCrop] = useState<PhotoCrop | null>(null);
  const upload = useRef<AbortController | null>(null);
  const [light, setLight] = useState(false);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  /** The photo on this screen; deleted unless it goes on to the results. */
  const held = useRef<string | null>(null);
  const cameraRef = useRef<CameraView>(null);
  /** Changes with every start and cancel, so an answer that comes too late is dropped. */
  const attempt = useRef(0);
  /** A ref, not state: a second tap can come before the screen is drawn again. */
  const capturing = useRef(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPermission();
    });
    return () => subscription.remove();
  }, [refreshPermission]);

  useEffect(() => () => {
    stopReading();
    drop();
  }, []);

  function drop() {
    if (held.current) forgetScanPhoto(held.current);
    held.current = null;
  }

  /** `choose` gives the photo, or null when the user changed their mind. */
  async function read(choose: () => Promise<string | Photo | null>) {
    const mine = ++attempt.current;
    const current = () => attempt.current === mine;
    let photo: string | null = null;
    try {
      const chosen = await choose();
      photo = typeof chosen === 'string' ? chosen : chosen?.uri ?? null;
      if (!current()) return void (photo && forgetScanPhoto(photo));
      if (!photo) return setPhase({ is: 'aiming' });
      held.current = photo;
      setLight(false);
      if (usesCloudOcr) {
        const size = typeof chosen === 'string' ? await Image.getSize(photo) : chosen;
        if (!current()) return;
        if (!size || !(size.width > 0 && size.height > 0)) throw new Error('Missing photo dimensions.');
        setCrop(null);
        setPhase({ is: 'crop', photo: { uri: photo, width: size.width, height: size.height } });
        return;
      }
      setPhase({ is: 'reading', photo });
      if (table) {
        const found = await scanTable(photo, table.field);
        if (!current()) return;
        if (!found) return setPhase({ is: 'problem', problem: 'no_value', photo });
        // Only the number is needed, so the photo goes at once.
        drop();
        return table.onRead(found);
      }
      const result = await scanLabel(photo);
      if (!current()) return;
      if (result.kind === 'label') {
        held.current = null;
        onScanned(result);
      } else setPhase({ is: 'problem', problem: result.kind, photo });
    } catch (error) {
      if (__DEV__) console.warn('scan failed', error instanceof Error ? error.name : 'UnknownError');
      if (current()) setPhase({ is: 'problem', problem: 'failed', photo });
    }
  }

  function capture() {
    if (!ready || capturing.current) return;
    capturing.current = true;
    setPhase({ is: 'reading', photo: null });
    void read(async () => {
      try {
        return (await cameraRef.current?.takePictureAsync({ quality: 0.9 })) ?? null;
      } finally {
        capturing.current = false;
      }
    });
  }

  function pick() {
    void read(async () => {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      return picked.canceled ? null : picked.assets[0] ?? null;
    });
  }

  function stopReading() {
    attempt.current++;
    upload.current?.abort();
    upload.current = null;
    cancelReading();
  }

  function aim() {
    stopReading();
    drop();
    if (phase.is === 'crop' || phase.is === 'problem' || (phase.is === 'reading' && phase.photo)) {
      setReady(false);
    }
    setPhase({ is: 'aiming' });
  }

  async function confirmCrop(photo: Photo) {
    if (upload.current) return;
    const controller = new AbortController();
    upload.current = controller;
    const mine = ++attempt.current;
    setPhase({ is: 'reading', photo: photo.uri });
    try {
      const result = await scanGoogleLabel(photo, crop, controller.signal);
      if (attempt.current !== mine) {
        if (result.kind === 'label') forgetScanPhoto(result.label.photo.uri);
        return;
      }
      if (result.kind === 'label') {
        if (held.current !== result.label.photo.uri) drop();
        held.current = null;
        onScanned(result);
      } else {
        setPhase({ is: 'problem', problem: result.kind, photo: photo.uri });
      }
    } catch {
      if (attempt.current === mine) setPhase({ is: 'problem', problem: 'failed', photo: photo.uri });
    } finally {
      if (upload.current === controller) upload.current = null;
    }
  }

  if (phase.is === 'crop') {
    return <LabelCropScreen
      photo={phase.photo} crop={crop}
      onCrop={setCrop} onReset={() => setCrop(null)} onClose={aim} onRetake={aim}
      onRead={() => void confirmCrop(phase.photo)}
    />;
  }

  // A photo from the library needs no camera, so its progress and problems are shown without the permission too.
  if (phase.is === 'aiming' && !permission?.granted) {
    return (
      <PermissionScreen
        denied={permission?.canAskAgain === false}
        usesCloudOcr={usesCloudOcr}
        onAllow={() => void requestPermission()}
        onSettings={() => void Linking.openSettings()}
        onWrite={onWrite}
        onPick={pick}
        onClose={onClose}
      />
    );
  }

  const photo = phase.is === 'aiming' ? null : phase.photo;
  return (
    <View style={styles.screen}>
      <View style={styles.finder}>
        {permission?.granted && phase.is !== 'problem' && !photo && (
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" enableTorch={light}
            onCameraReady={() => setReady(true)} onMountError={() => { setReady(false); setBroken(true); }}
          />
        )}
        {photo && (
          <Image source={{ uri: photo }} resizeMode="contain" blurRadius={phase.is === 'problem' ? 12 : 0} style={StyleSheet.absoluteFill} />
        )}
        {phase.is === 'aiming' && <Corners />}
        {phase.is === 'reading' && photo && <ScanLine />}
      </View>

      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <RoundButton icon="close" label={strings.close} onPress={onClose} />
        {phase.is === 'aiming' && kept > 0 && (
          <Pressable accessibilityRole="button" accessibilityLabel={strings.keptLabel(kept)} onPress={onClose} style={({ pressed }) => [styles.kept, pressed && { opacity: 0.6 }]}>
            <Text maxFontSizeMultiplier={1.4} style={styles.keptText}>{strings.kept(kept)}</Text>
          </Pressable>
        )}
        {phase.is === 'aiming' && (
          <RoundButton icon="light" label={strings.light} selected={light} onPress={() => setLight(!light)} />
        )}
      </View>

      {phase.is !== 'problem' && (
        <View style={[styles.panel, { paddingBottom: insets.bottom + 16 }]}>
          <Text accessibilityLiveRegion="polite" style={styles.hint}>{phase.is === 'reading' ? strings.reading : broken ? strings.noCamera : table ? strings.aimTable : strings.aim}</Text>
          {phase.is === 'reading' ? (
            <View style={styles.controls}><QuietAction label={strings.cancel} onPress={aim} onPhoto /></View>
          ) : (
            <View style={styles.controls}>
              <RoundButton icon="gallery" label={strings.gallery} onPress={pick} size={52} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={strings.capture}
                accessibilityState={{ disabled: !ready }}
                onPress={capture}
                style={({ pressed }) => [styles.shutter, pressed && styles.shutterPressed]}
              >
                <View style={styles.shutterInside} />
              </Pressable>
              <RoundButton icon="keyboard" label={strings.write} onPress={onWrite} size={52} />
            </View>
          )}
          {__DEV__ && phase.is === 'aiming' && <QuietAction label={strings.sample} onPress={() => void read(nextSample)} onPhoto />}
        </View>
      )}

      {phase.is === 'problem' && (
        <Notice {...PROBLEMS[phase.problem]}>
          {phase.problem !== 'unavailable' && <MainAction label={strings.again} onPress={aim} />}
          <QuietAction label={strings.write} onPress={onWrite} />
        </Notice>
      )}
    </View>
  );
}

function Corners() {
  return (
    <View pointerEvents="none" style={styles.frame}>
      <View style={[styles.corner, styles.topLeft]} />
      <View style={[styles.corner, styles.topRight]} />
      <View style={[styles.corner, styles.bottomLeft]} />
      <View style={[styles.corner, styles.bottomRight]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: look.night },
  finder: { flex: 1, overflow: 'hidden' },
  top: { position: 'absolute', left: 14, right: 14, top: 0, flexDirection: 'row', justifyContent: 'space-between' },
  kept: { minHeight: 44, minWidth: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: look.overPhoto },
  keptText: { color: look.white, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  panel: { backgroundColor: look.night, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -28, paddingTop: 16, gap: 14 },
  hint: { color: look.white, fontSize: 19, lineHeight: 25, fontWeight: '700', textAlign: 'center', paddingHorizontal: 20 },
  controls: { minHeight: 88, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  shutter: { width: 88, height: 88, borderRadius: 44, borderWidth: 4, borderColor: look.white, padding: 5 },
  shutterPressed: { transform: [{ scale: 0.95 }] },
  shutterInside: { flex: 1, borderRadius: 40, backgroundColor: look.white },
  frame: { position: 'absolute', left: 26, right: 26, top: '28%', height: '38%' },
  corner: { position: 'absolute', width: 34, height: 34, borderColor: look.white },
  topLeft: { left: 0, top: 0, borderLeftWidth: 4, borderTopWidth: 4, borderTopLeftRadius: 12 },
  topRight: { right: 0, top: 0, borderRightWidth: 4, borderTopWidth: 4, borderTopRightRadius: 12 },
  bottomLeft: { left: 0, bottom: 0, borderLeftWidth: 4, borderBottomWidth: 4, borderBottomLeftRadius: 12 },
  bottomRight: { right: 0, bottom: 0, borderRightWidth: 4, borderBottomWidth: 4, borderBottomRightRadius: 12 },
});
