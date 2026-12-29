import { useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import type { KnownProduct } from '../../api/types';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { sourceName, sourceNote } from './recordSource';

/** Where it comes from, always in sight; the date, the licence and the words as printed open under it. */
export function SourceRow({ record, children }: { record: KnownProduct | null; children?: ReactNode }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const label = record ? t('record.from', { name: sourceName(record) }) : t('ingredients.raw');
  const muted = [typography.note, { color: colors.muted }];
  const url = record?.label.url;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.source, { borderColor: colors.line }, pressed && styles.dimmed]}
      >
        <Icon name="document" size={18} color={colors.muted} />
        <Text numberOfLines={open ? undefined : 1} style={[...muted, styles.fill]}>{label}</Text>
        <Icon name={open ? 'up' : 'down'} size={18} color={colors.muted} />
      </Pressable>
      {open && (
        <View style={styles.about}>
          {record && <Text style={muted}>{sourceNote(record)}</Text>}
          {url && <Button variant="text" align="start" accessibilityRole="link" label={t('record.openSource')} onPress={() => void Linking.openURL(url)} />}
          {children}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  source: { ...touchTarget, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, marginTop: spacing.sm, marginBottom: -spacing.xs },
  about: { paddingTop: spacing.xs, gap: spacing.xs },
  dimmed: { opacity: 0.6 },
});
