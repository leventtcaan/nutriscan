import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { RoundButton, Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { getPantry, openProductFields } from './pantry';
import type { Shelf } from './pantryStore';
import { Board, PackPicture, Tape } from './Shelf';

interface SaveScreenProps {
  onSaved: () => void;
  /** While true, leaving would look like cancelling something that is still being kept. */
  onSaving?: (saving: boolean) => void;
  onCancel: () => void;
}

export function SaveScreen({ onSaved, onSaving, onCancel }: SaveScreenProps) {
  const { label } = useSession();
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const working = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function mark(next: boolean) {
    working.current = next;
    if (!mounted.current) return;
    setSaving(next);
    onSaving?.(next);
  }

  async function save(shelf: Shelf) {
    if (working.current) return;
    if (!name.trim()) {
      setError(t('save.empty'));
      return;
    }
    mark(true);
    setError(null);
    try {
      await getPantry().add({ ...openProductFields(), name: name.trim(), shelf });
      mark(false);
      if (mounted.current) onSaved();
    } catch {
      mark(false);
      if (mounted.current) setError(t('save.error'));
    }
  }

  return (
    <Screen
      background={colors.shelf.room}
      left={<RoundButton icon="close" label={t('save.cancel')} onPress={onCancel} disabled={saving} />}
      footer={(
        <>
          {error && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.note, styles.error, { color: colors.danger }]}>{error}</Text>}
          {saving && <Text accessibilityLiveRegion="polite" style={[typography.note, styles.center, { color: colors.muted }]}>{t('save.saving')}</Text>}
          <View style={styles.shelves}>
            {(['buy', 'avoid'] as const).map((shelf) => (
              <Pressable
                key={shelf}
                accessibilityRole="button"
                accessibilityLabel={t(`pantry.${shelf}`)}
                accessibilityHint={t(`pantry.${shelf}Note`)}
                onPress={() => void save(shelf)}
                style={({ pressed }) => [styles.shelf, { backgroundColor: colors.paper }, pressed && styles.pressed]}
              >
                <View style={styles.tape}><Tape shelf={shelf} large /></View>
                <Text style={[typography.note, styles.center, { color: colors.muted }]}>{t(`pantry.${shelf}Note`)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    >
      <View style={styles.product}>
        <PackPicture name={name} uri={label?.photo.uri ?? null} height={210} />
      </View>
      <View style={styles.board}><Board /></View>
      <Text style={[typography.body, styles.strong, { color: colors.text }]}>{t('save.nameLabel')}</Text>
      <TextInput
        accessibilityLabel={t('save.nameLabel')}
        autoCapitalize="sentences"
        autoFocus
        maxLength={40}
        placeholder={t('save.placeholder')}
        placeholderTextColor={colors.muted}
        returnKeyType="done"
        value={name}
        onChangeText={(value) => { setName(value); setError(null); }}
        style={[typography.button, styles.input, { backgroundColor: colors.paper, color: colors.text }]}
      />
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.question, { color: colors.text }]}>{t('save.title')}</Text>
      <Text style={[typography.note, styles.center, { color: colors.muted }]}>{t('save.note')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  product: { alignItems: 'center' },
  board: { marginHorizontal: -spacing.lg, marginBottom: spacing.lg },
  strong: { fontWeight: '700' },
  input: { ...touchTarget, minHeight: 54, borderRadius: 14, paddingHorizontal: spacing.md, marginTop: 6, fontWeight: '500' },
  question: { textAlign: 'center', marginTop: spacing.lg, marginBottom: 4 },
  center: { textAlign: 'center' },
  error: { fontWeight: '700' },
  shelves: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  shelf: { ...touchTarget, minHeight: 104, flexGrow: 1, flexBasis: 150, borderRadius: 22, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm },
  tape: { alignSelf: 'center' },
  pressed: { transform: [{ scale: 0.97 }] },
});
