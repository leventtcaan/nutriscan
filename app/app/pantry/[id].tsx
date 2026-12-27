import { router, useLocalSearchParams } from 'expo-router';
import { ProductScreen } from '../../src/features/pantry/ProductScreen';
import { getPantry } from '../../src/features/pantry/pantry';
import { openStored } from '../../src/features/results/photo';
import { replaceStored } from '../../src/state/session';

export default function StoredProduct() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <ProductScreen
      id={id}
      onBack={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))}
      onResult={(product) => {
        openStored(product);
        router.push('/results');
      }}
      onLookAgain={() => {
        replaceStored(id, getPantry().get().products.find((product) => product.id === id)?.name);
        router.push('/scan');
      }}
    />
  );
}
