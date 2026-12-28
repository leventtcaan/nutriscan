import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing, useTheme } from '../theme';

/** One row of a white group on the grey page. The rows are separate so long lists can still be virtualised. */
export function CardRow({ first, last, children }: { first: boolean; last: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: colors.paper }, first && styles.first, last && styles.last]}>
      {!first && <View style={[styles.line, { backgroundColor: colors.line }]} />}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginHorizontal: spacing.md, paddingHorizontal: spacing.md },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  line: { height: StyleSheet.hairlineWidth },
});
