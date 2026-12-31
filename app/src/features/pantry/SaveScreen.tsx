import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { Icon } from '../../components/Icon';
import { RoundButton, Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { confirmReplacement, getPantry, openProductFields } from './pantry';
import type { Shelf } from './pantryStore';
import { PackPicture } from './Pack';
import { titleFrom } from './title';

interface SaveScreenProps {
  onSaved: () => void;
  keepSeparateFrom?: string;
  /** While true, leaving would look like cancelling something that is still being kept. */
  onSaving?: (saving: boolean) => void;
  onCancel: () => void;
}

export function SaveScreen({ onSaved, onSaving, onCancel, keepSeparateFrom }: SaveScreenProps) {
  const { label, pack, draft } = useSession();
  const fallback = titleFrom(draft.ingredientsText);
  const { colors } = useTheme();
  const suggested = pack?.name?.slice(0, 40).trim() ?? '';
  const [name, setName] = useState(suggested);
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

  async function save(shelf: Shelf, decision?: { replace?: string }) {
    if (working.current) return;
    mark(true);
    setError(null);
    try {
      const pantry = getPantry();
      await pantry.load();
      if (!mounted.current) return;
      const { products, status } = pantry.get();
      if (status !== 'ready') throw new Error('The pantry could not be opened.');
      const fields = openProductFields();
      const foldName = (text: string) => text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('tr-TR');
      const trimmed = name.trim();
      const usedNames = new Set(products.map((product) => foldName(product.name)));
      let title = trimmed || fallback;
      for (let count = 2; !trimmed && usedNames.has(foldName(title)); count += 1) {
        title = `${fallback} ${count}`;
      }
      const duplicate = !decision && products.find((product) => product.id !== keepSeparateFrom && (
        (trimmed && foldName(product.name) === foldName(trimmed))
        || (fields.barcode && product.barcode === fields.barcode)
        || (fields.ingredientsText.trim() && product.ingredientsText.trim() === fields.ingredientsText.trim())
      ));
      if (duplicate) {
        mark(false);
        confirmReplacement(duplicate.name, () => void save(shelf, {}), () => void save(shelf, { replace: duplicate.id }));
        return;
      }
      if (decision?.replace) {
        // The product keeps the name it is known by at home, unless another one was typed just now.
        const renamed = trimmed && trimmed !== suggested ? { name: trimmed } : {};
        await pantry.update(decision.replace, { ...fields, ...renamed, shelf, checkedAt: Date.now(), photoUri: fields.photoUri ?? null });
      } else {
        await pantry.add({ ...fields, name: title, shelf });
      }
      mark(false);
      if (mounted.current) onSaved();
    } catch {
      mark(false);
      if (mounted.current) setError(t('save.error'));
    }
  }

  return (
    <Screen
      background={colors.canvas}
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
                <Icon name={shelf === 'buy' ? 'heart-full' : 'close'} size={28} color={shelf === 'buy' ? colors.accent : colors.danger} />
                <Text style={[typography.heading, { color: colors.text }]}>{t(`pantry.${shelf}`)}</Text>
                <Text style={[typography.note, styles.center, { color: colors.muted }]}>{t(`pantry.${shelf}Note`)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    >
      <View style={styles.product}>
        <PackPicture name={name || fallback} uri={pack?.picture ?? label?.photo.uri ?? null} size={180} />
      </View>
      <Text style={[typography.body, styles.strong, { color: colors.text }]}>{t('save.nameLabel')}</Text>
      <TextInput
        accessibilityLabel={t('save.nameLabel')}
        autoCapitalize="sentences"
        maxLength={40}
        placeholder={fallback}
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
  product: { alignItems: 'center', marginBottom: spacing.lg },
  strong: { fontWeight: '700' },
  input: { ...touchTarget, minHeight: 54, borderRadius: 14, paddingHorizontal: spacing.md, marginTop: 6, fontWeight: '500' },
  question: { textAlign: 'center', marginTop: spacing.lg, marginBottom: 4 },
  center: { textAlign: 'center' },
  error: { fontWeight: '700' },
  shelves: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  shelf: { ...touchTarget, minHeight: 104, flexGrow: 1, flexBasis: 150, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 4, padding: spacing.sm },
  pressed: { transform: [{ scale: 0.97 }] },
});
