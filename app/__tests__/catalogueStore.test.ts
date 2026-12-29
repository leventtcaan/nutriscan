import { AppState, type AppStateStatus } from 'react-native';
import { connectCatalogue, getMatcher, keepCatalogue } from '../src/features/products/catalogueStore';

const catalogue = { products: [['8690000000017', 'Kakaolu gofret', 'Örnek']], foods: [] };
const settle = () => new Promise((done) => { setTimeout(done, 0); });

it('downloads the list when the user comes back, if there was no connection at the start', async () => {
  let change!: (state: AppStateStatus) => void;
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    change = listener;
    return { remove } as never;
  });
  connectCatalogue(null);
  const getCatalogue = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(catalogue);
  const stop = keepCatalogue({ getCatalogue } as never);
  await settle();
  expect(getMatcher()).toBeNull();
  change('background');
  await settle();
  expect(getCatalogue).toHaveBeenCalledTimes(1);
  change('active');
  await settle();
  expect(getMatcher()).not.toBeNull();
  // It is there and new: coming back again asks for nothing.
  change('active');
  await settle();
  expect(getCatalogue).toHaveBeenCalledTimes(2);
  stop();
  expect(remove).toHaveBeenCalled();
});
