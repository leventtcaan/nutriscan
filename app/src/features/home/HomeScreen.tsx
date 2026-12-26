import { useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Button } from '../../components/Button';
import { RoundButton, Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { getSession, updateSession, useSession } from '../../state/session';
import { fixed, spacing, touchTarget, typography, useTheme } from '../../theme';

interface HomeScreenProps {
  client?: ApiClient;
  onScan: () => void;
  onType: () => void;
  onPerson: () => void;
  onSettings: () => void;
}

/** Where a product starts. "Dolap" takes this place later; scanning stays its main action. */
export function HomeScreen({ client = api, onScan, onType, onPerson, onSettings }: HomeScreenProps) {
  const { personName } = useSession();
  const { colors } = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const name = personName ?? t('who.selfShort');

  useEffect(() => {
    if (getSession().catalog.length > 0) return;
    // Only names; a scan works without them, so a failure stays silent and the next screen tries again.
    client.listConditions().then(({ conditions }) => updateSession({ catalog: conditions }), () => undefined);
  }, [client]);

  return (
    <Screen
      left={(
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('home.person', { name })}
          onPress={onPerson}
          style={({ pressed }) => [styles.person, { backgroundColor: colors.soft }, pressed && styles.dimmed]}
        >
          <View style={styles.avatar}><Text allowFontScaling={false} style={styles.initial}>{name[0].toLocaleUpperCase('tr-TR')}</Text></View>
          <Text maxFontSizeMultiplier={1.6} numberOfLines={1} style={[typography.body, styles.name, { color: colors.text }]}>{name}</Text>
        </Pressable>
      )}
      right={<RoundButton icon="settings" label={t('settings.title')} onPress={onSettings} />}
      footer={(
        <>
          <Button icon="camera" label={t('home.scan')} onPress={onScan} />
          <Button variant="text" label={t('home.type')} onPress={onType} />
        </>
      )}
    >
      <Image
        accessibilityIgnoresInvertColors
        accessible
        accessibilityLabel={t('home.photo')}
        source={require('../../../assets/photos/shelf.jpg')}
        resizeMode="cover"
        style={[styles.photo, { height: Math.round(height * (fontScale > 1.3 ? 0.3 : 0.48)) }]}
      />
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.title, { color: colors.text }]}>{t('home.title')}</Text>
      <Text style={[typography.body, { color: colors.muted }]}>{t('home.body')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  person: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: 22, paddingLeft: 5, paddingRight: spacing.md },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: fixed.yellow, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 17, fontWeight: '800', color: fixed.ink },
  name: { fontWeight: '700' },
  dimmed: { opacity: 0.6 },
  photo: { width: '100%', borderRadius: 28 },
  title: { marginTop: spacing.lg, marginBottom: spacing.xs },
});
