import { StatusBar } from 'expo-status-bar';
import { Image, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePaper } from './look';
import { MainAction, QuietAction, RoundButton, styles as shared } from './parts';
import { strings } from './strings';

/** Before the system asks, say why; after a lasting "no", only the phone's settings can turn the camera on. */
export function PermissionScreen({ denied, usesCloudOcr = false, onAllow, onSettings, onWrite, onPick, onClose }: {
  denied: boolean; usesCloudOcr?: boolean; onAllow: () => void; onSettings: () => void;
  onWrite: () => void; onPick: () => void; onClose: () => void;
}) {
  const paper = usePaper();
  const dark = useColorScheme() === 'dark';
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: paper.paper }]}>
      {/* The camera behind this route wants light text; this page is paper. */}
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Image source={require('./assets/shelf.jpg')} accessibilityLabel={strings.shelfPhoto} resizeMode="cover" style={styles.photo} />
      <View style={styles.close}><RoundButton icon="close" label={strings.close} onPress={onClose} /></View>
      <View style={styles.bottom}>
        <Text accessibilityRole="header" style={[styles.title, { color: paper.text }]}>
          {denied ? strings.deniedTitle : strings.askTitle}
        </Text>
        <Text style={[shared.body, styles.text, { color: paper.muted }]}>{denied ? strings.deniedBody : usesCloudOcr ? strings.askCloudBody : strings.askBody}</Text>
        <MainAction label={denied ? strings.deniedSettings : strings.askAllow} onPress={denied ? onSettings : onAllow} />
        <QuietAction label={strings.gallery} onPress={onPick} />
        <QuietAction label={strings.writeInstead} onPress={onWrite} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  photo: { height: '34%', flexShrink: 1, width: 'auto', marginHorizontal: 20, marginTop: 64, borderRadius: 28 },
  close: { position: 'absolute', right: 20, top: 64 },
  bottom: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12 },
  title: { fontSize: 31, lineHeight: 35, fontWeight: '800', letterSpacing: -0.5 },
  text: { marginTop: 8, marginBottom: 18 },
});
