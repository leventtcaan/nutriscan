import { memo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { useTheme } from '../../theme';
import { getPantry } from './pantry';
import type { Product } from './pantryStore';

/** The product's picture: its photo, or its name when there is none. */
export const Pack = memo(function Pack({ product, size }: { product: Pick<Product, 'name' | 'photo'>; size: number }) {
  return <PackPicture name={product.name} uri={getPantry().photoUri(product)} size={size} />;
});

export function PackPicture({ name, uri, size }: { name: string; uri: string | null; size: number }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.pack, { width: size, height: size, borderRadius: Math.min(18, size * 0.18), backgroundColor: colors.soft }]}
    >
      {uri
        ? <Image source={{ uri }} fadeDuration={0} resizeMode="cover" style={styles.photo} />
        : <Text allowFontScaling={false} adjustsFontSizeToFit numberOfLines={3} style={[styles.name, { fontSize: Math.max(11, size * 0.13), color: colors.muted }]}>{name}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  pack: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  name: { fontWeight: '700', textAlign: 'center', padding: 4 },
});
