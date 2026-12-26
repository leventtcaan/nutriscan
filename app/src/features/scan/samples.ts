import { Asset } from 'expo-asset';

// Development only: the simulator has no camera. Metro drops these photos from release builds with the __DEV__ branch.
const modules: number[] = __DEV__ ? [
  require('../../../experiments/resimler/resim_2.jpeg'),
  require('../../../experiments/resimler/resim_3.jpeg'),
  require('../../../experiments/resimler/resim_14.jpeg'),
  require('../../../experiments/resimler/resim_20.jpeg'),
] : [];

let turn = 0;

/** File address of the next sample label. */
export async function nextSample(): Promise<string> {
  const asset = Asset.fromModule(modules[turn++ % modules.length]);
  await asset.downloadAsync();
  return asset.localUri ?? asset.uri;
}
