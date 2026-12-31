import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import { forgetPhoto } from '../../../modules/label-ocr';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t, type TrKey } from '../../i18n';
import { addGuest, PERSON_COLORS, PersonError } from '../../state/people';
import { useSession } from '../../state/session';
import { fixed, spacing, typography, useTheme } from '../../theme';
import { bundledConditions } from '../conditions/bundledConditions';
import { conditionNames } from '../results/resultsModel';
import { type GuestCode, guestId, readCode, untilText } from './guestCode';

/** Reads a guest's code from the camera or from a picture they sent. Nobody is added before the host says so. */
export function GuestScreen({ onBack, onAdded }: { onBack: () => void; onAdded: () => void }) {
  const { catalog, conditionNames: remembered, people } = useSession();
  const { colors } = useTheme();
  const [permission, requestPermission, refreshPermission] = useCameraPermissions();
  const [guest, setGuest] = useState<GuestCode | null>(null);
  const [problem, setProblem] = useState<TrKey | null>(null);
  const working = useRef(false);
  /** The camera reports the same code many times a second. */
  const lastRead = useRef<string | null>(null);

  useEffect(() => {
    // Back from the phone's settings, where the camera may have been allowed.
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void refreshPermission(); });
    return () => subscription.remove();
  }, [refreshPermission]);

  function take(text: string) {
    if (guest || lastRead.current === text) return;
    lastRead.current = text;
    // What the service answers for, when that is known: a need it would refuse must not be accepted here.
    const known = (catalog.length > 0 ? catalog : bundledConditions).map(({ condition_id }) => condition_id);
    const read = readCode(text, known);
    if (read.kind === 'guest') {
      setGuest(read.guest);
      setProblem(null);
    } else setProblem(`guest.${read.kind}`);
  }

  async function fromPhoto() {
    if (working.current) return;
    working.current = true;
    setProblem(null);
    let uri: string | null = null;
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (picked.canceled) return;
      uri = picked.assets[0].uri;
      const [code] = await scanFromURLAsync(uri, ['qr']);
      lastRead.current = null;
      if (code) take(code.data);
      else setProblem('guest.noCode');
    } catch {
      setProblem('guest.noCode');
    } finally {
      if (uri) forgetPhoto(uri);
      working.current = false;
    }
  }

  async function add(wanted: GuestCode) {
    if (working.current) return;
    working.current = true;
    setProblem(null);
    try {
      await addGuest(wanted);
      onAdded();
    } catch (error) {
      setProblem(error instanceof PersonError && (error.reason === 'older' || error.reason === 'expired') ? `guest.${error.reason}` : 'guest.failed');
    } finally {
      working.current = false;
    }
  }

  const warning = problem && (
    <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.body, styles.warning, { color: colors.danger }]}>{t(problem)}</Text>
  );

  if (guest) {
    const known = people.find(({ id }) => id === guestId(guest.key));
    return (
      <Screen
        onBack={onBack}
        footer={(
          <>
            {warning}
            <Button label={t(known ? 'guest.yesUpdate' : 'guest.yes')} onPress={() => void add(guest)} />
            <Button variant="text" label={t('guest.no')} onPress={onBack} />
          </>
        )}
      >
        <View style={styles.person}><Avatar person={{ name: guest.name, color: known?.color ?? PERSON_COLORS[0] }} size={96} /></View>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.center, { color: colors.text }]}>
          {t(known ? 'guest.update' : 'guest.confirm', { name: guest.name })}
        </Text>
        <Text style={[typography.heading, styles.center, styles.gap, { color: colors.text }]}>{conditionNames(guest.conditions, catalog.length > 0 ? catalog : bundledConditions as never, remembered).join(', ')}</Text>
        <Text style={[typography.body, styles.center, styles.gap, { color: colors.muted }]}>{t('guest.leaves', { until: untilText(guest.until) })}</Text>
      </Screen>
    );
  }

  return (
    <Screen
      onBack={onBack}
      title={t('guest.add')}
      scroll={false}
      footer={(
        <>
          {warning}
          {permission && !permission.granted && (
            <Button label={t('guest.camera')} onPress={() => void (permission.canAskAgain ? requestPermission() : Linking.openSettings())} />
          )}
          <Button variant={permission?.granted ? 'primary' : 'text'} label={t('guest.fromPhoto')} onPress={() => void fromPhoto()} />
        </>
      )}
    >
      <Text style={[typography.body, styles.center, styles.aim, { color: colors.text }]}>{t(permission?.granted ? 'guest.aim' : 'guest.askCamera')}</Text>
      {permission?.granted && (
        <View style={styles.finder}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => take(data)}
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  gap: { marginTop: spacing.sm },
  warning: { fontWeight: '700', textAlign: 'center', marginBottom: spacing.xs },
  person: { alignItems: 'center', marginVertical: spacing.lg },
  aim: { paddingHorizontal: spacing.lg, marginBottom: spacing.sm },
  finder: { flex: 1, marginHorizontal: spacing.lg, borderRadius: 24, overflow: 'hidden', backgroundColor: fixed.night },
});
