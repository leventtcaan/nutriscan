import { memo, type ReactNode } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { fixed, spacing, typography, useTheme } from '../../theme';
import { getPantry } from './pantry';
import type { Product, Shelf } from './pantryStore';

/** The pack as it stands on the shelf: its photo, or its name when there is none. */
export const Pack = memo(function Pack({ product, height }: { product: Pick<Product, 'name' | 'photo'>; height: number }) {
  return <PackPicture name={product.name} uri={getPantry().photoUri(product)} height={height} />;
});

export function PackPicture({ name, uri, height }: { name: string; uri: string | null; height: number }) {
  const size = { height, width: Math.round(height * 0.72) };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.pack, size]}>
      {uri
        ? <Image source={{ uri }} fadeDuration={0} resizeMode="cover" style={styles.photo} />
        : (
          <View style={styles.card}>
            <Text allowFontScaling={false} adjustsFontSizeToFit numberOfLines={4} style={[styles.cardText, { fontSize: Math.max(11, height * 0.11) }]}>{name}</Text>
          </View>
        )}
    </View>
  );
}

/** Paper tape with the shelf's name in handwriting. */
export function Tape({ shelf, large = false }: { shelf: Shelf; large?: boolean }) {
  return (
    <View style={[styles.tape, { backgroundColor: shelf === 'buy' ? fixed.yellow : '#C4301C' }]}>
      <Text maxFontSizeMultiplier={1.6} style={[styles.tapeText, large && styles.tapeLarge, { color: shelf === 'buy' ? fixed.ink : fixed.white }]}>
        {t(`pantry.${shelf}`)}
      </Text>
    </View>
  );
}

/** The wooden board under a row of packs. */
export function Board({ children }: { children?: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.board, { backgroundColor: colors.shelf.board, borderColor: colors.shelf.edge }]}>{children}</View>;
}

const styles = StyleSheet.create({
  pack: { backgroundColor: fixed.white, borderRadius: 4, padding: 3, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 1, height: 1 }, elevation: 3 },
  photo: { flex: 1, borderRadius: 2 },
  card: { flex: 1, borderTopWidth: 10, borderColor: '#2438B8', alignItems: 'center', justifyContent: 'center', padding: 4 },
  cardText: { color: fixed.ink, fontWeight: '800', textAlign: 'center' },
  tape: { alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 4, borderRadius: 3, transform: [{ rotate: '-1.6deg' }] },
  tapeText: { ...typography.handwriting, fontSize: 21, lineHeight: 29 },
  tapeLarge: { fontSize: 26, lineHeight: Platform.OS === 'ios' ? 36 : 32 },
  board: { minHeight: 27, borderBottomWidth: 7, paddingVertical: 5, paddingHorizontal: spacing.xs },
});
