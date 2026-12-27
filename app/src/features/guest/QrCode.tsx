import qrcode from 'qrcode-generator';
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { fixed } from '../../theme';

/** The white edge around a code; readers need four empty squares there. */
const QUIET = 4;

/** Drawn with plain views, dark squares next to each other as one bar. Whole points only, or hairlines show between them. */
export const QrCode = memo(function QrCode({ text, size, label }: { text: string; size: number; label: string }) {
  const { count, bars } = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(text, 'Byte');
    code.make();
    const modules = code.getModuleCount();
    const found: { row: number; from: number; length: number }[] = [];
    for (let row = 0; row < modules; row++) {
      for (let column = 0; column < modules; column++) {
        if (!code.isDark(row, column)) continue;
        const from = column;
        while (column < modules && code.isDark(row, column)) column++;
        found.push({ row, from, length: column - from });
      }
    }
    return { count: modules, bars: found };
  }, [text]);
  const cell = Math.max(2, Math.floor(size / (count + 2 * QUIET)));
  const side = cell * (count + 2 * QUIET);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={[styles.code, { width: side, height: side }]}>
      {bars.map(({ row, from, length }) => (
        <View
          key={`${row}-${from}`}
          style={[styles.bar, { left: (from + QUIET) * cell, top: (row + QUIET) * cell, width: length * cell, height: cell }]}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  code: { backgroundColor: fixed.white, alignSelf: 'center' },
  bar: { position: 'absolute', backgroundColor: '#000000' },
});
