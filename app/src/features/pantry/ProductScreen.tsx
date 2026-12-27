import { useEffect, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { Button } from '../../components/Button';
import { RoundButton, Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { fixed, spacing, touchTarget, typography, useTheme } from '../../theme';
import { getPantry, usePantry } from './pantry';
import { daysSince, isOld, type Product, type Shelf } from './pantryStore';
import { Board, Pack } from './Shelf';

function checkedText(time: number, now: number): string {
  const date = new Date(time);
  return date.toDateString() === new Date(now).toDateString()
    ? t('product.checkedToday')
    : t('product.checked', { date: date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) });
}

interface ProductScreenProps {
  id: string;
  onBack: () => void;
  onResult: (product: Product) => void;
  onLookAgain: (id: string) => void;
}

export function ProductScreen({ id, onBack, onResult, onLookAgain }: ProductScreenProps) {
  const { status, products } = usePantry();
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [now, setNow] = useState(Date.now);
  const product = products.find((item) => item.id === id);

  useEffect(() => {
    void getPantry().load();
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const time = Date.now();
      setNow(time);
      const midnight = new Date(time);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, midnight.getTime() - time);
    }
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  if (!product) {
    return (
      <Screen background={colors.shelf.room} onBack={onBack}>
        {status !== 'loading' && <Text accessibilityLiveRegion="polite" style={[typography.body, { color: colors.text }]}>{t('product.missing')}</Text>}
      </Screen>
    );
  }

  const old = isOld(product, now);

  async function rename() {
    if (!name?.trim() || renaming) return;
    setRenaming(true);
    setFailed(false);
    try {
      await getPantry().update(id, { name: name.trim() });
      setName(null);
    } catch {
      setFailed(true);
    } finally {
      setRenaming(false);
    }
  }

  async function move(shelf: Shelf) {
    setFailed(false);
    await getPantry().update(id, { shelf }).catch(() => setFailed(true));
  }

  function confirmRemove(name: string) {
    Alert.alert(t('product.removeTitle', { name }), t('product.removeBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('product.removeConfirm'),
        style: 'destructive',
        onPress: () => {
          setFailed(false);
          getPantry().remove(id).then(onBack, () => setFailed(true));
        },
      },
    ]);
  }

  return (
    <Screen
      background={colors.shelf.room}
      onBack={onBack}
      right={<RoundButton icon="trash" label={t('product.remove')} onPress={() => confirmRemove(product.name)} />}
      footer={(
        <>
          {failed && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.note, styles.strong, { color: colors.danger }]}>{t('product.error')}</Text>}
          {/* An old label may no longer be true, so looking again comes first then. */}
          <Button label={t(old ? 'product.again' : 'product.result')} onPress={() => (old ? onLookAgain(id) : onResult(product))} />
          <Button variant="text" label={t(old ? 'product.result' : 'product.again')} onPress={() => (old ? onResult(product) : onLookAgain(id))} />
        </>
      )}
    >
      <View accessible accessibilityRole="image" accessibilityLabel={t('product.photo', { name: product.name })} style={styles.product}>
        <Pack product={product} height={230} />
      </View>
      <View style={styles.board}><Board /></View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.center, { color: colors.text }]}>{product.name}</Text>
      {name === null ? (
        <Button label={t('product.rename')} variant="text" onPress={() => setName(product.name)} />
      ) : (
        <>
          <TextInput
            accessibilityLabel={t('product.nameLabel')}
            autoCapitalize="sentences"
            maxLength={40}
            returnKeyType="done"
            editable={!renaming}
            onSubmitEditing={() => void rename()}
            value={name}
            onChangeText={setName}
            style={[typography.body, styles.input, { backgroundColor: colors.paper, color: colors.text }]}
          />
          <View style={styles.shelves}>
            <Button label={t('common.cancel')} variant="text" disabled={renaming} onPress={() => setName(null)} />
            <Button label={t('product.saveName')} variant="soft" disabled={renaming || !name.trim()} onPress={() => void rename()} />
          </View>
        </>
      )}
      <View style={styles.shelves}>
        {(['buy', 'avoid'] as const).map((shelf) => {
          const chosen = product.shelf === shelf;
          const [background, text] = !chosen ? [colors.paper, colors.text]
            : shelf === 'buy' ? [fixed.yellow, fixed.ink] : ['#C4301C', fixed.white];
          return (
            <Pressable
              key={shelf}
              accessibilityRole="radio"
              accessibilityLabel={t(`pantry.${shelf}`)}
              accessibilityState={{ checked: chosen }}
              onPress={() => { if (!chosen) void move(shelf); }}
              style={[styles.shelf, { backgroundColor: background }]}
            >
              <Text style={[typography.body, styles.strong, { color: text }]}>{t(`pantry.${shelf}`)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[typography.body, styles.center, old && styles.strong, { color: colors.text }]}>
        {old ? t('product.old', { count: daysSince(product.checkedAt, now) }) : checkedText(product.checkedAt, now)}
      </Text>
      {!old && <Text style={[typography.note, styles.center, { color: colors.muted }]}>{t('product.reminder')}</Text>}
      <View style={[styles.label, { backgroundColor: colors.paper }]}>
        <Text accessibilityRole="header" style={[typography.note, styles.strong, { color: colors.muted }]}>{t('product.text')}</Text>
        <Text style={[typography.label, { color: colors.text }]}>{product.ingredientsText.trim()}</Text>
        {!product.complete && <Text style={[typography.note, styles.strong, { color: colors.text }]}>{t('product.unread')}</Text>}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  product: { alignItems: 'center' },
  board: { marginHorizontal: -spacing.lg, marginBottom: spacing.md },
  center: { textAlign: 'center' },
  strong: { fontWeight: '700' },
  shelves: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.xs, marginVertical: spacing.sm },
  shelf: { ...touchTarget, justifyContent: 'center', borderRadius: 22, paddingHorizontal: 18, paddingVertical: spacing.xs },
  input: { ...touchTarget, borderRadius: 14, paddingHorizontal: spacing.md },
  label: { borderRadius: 14, padding: spacing.md, gap: 4, marginTop: spacing.md },
});
