import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { forgetPhoto } from '../../../modules/label-ocr';

/** Only camera and picker cache files are owned by the scan flow. */
export function forgetScanPhoto(uri: string): void {
  if (Platform.OS !== 'android') {
    forgetPhoto(uri);
    return;
  }
  try {
    const file = new File(uri);
    const cache = Paths.cache.uri.replace(/\/+$/, '') + '/';
    if (file.uri.startsWith(cache) && file.exists) file.delete();
  } catch {
    // Cache cleanup must not interrupt the scan.
  }
}
