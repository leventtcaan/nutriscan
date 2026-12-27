import type { RefObject } from 'react';
import { Platform, Share, type View } from 'react-native';

/** The picture is drawn on the phone and its file is removed once the share sheet closes. False when it cannot be made. */
async function sharePicture(view: RefObject<View | null>): Promise<boolean> {
  // React Native's own share sheet takes a file only on iOS.
  if (Platform.OS !== 'ios') return false;
  let uri: string;
  let release: (uri: string) => void;
  try {
    // Loaded here because the import itself throws in a build without the native part.
    const { captureRef, releaseCapture } = require('react-native-view-shot') as typeof import('react-native-view-shot');
    uri = await captureRef(view, { format: 'png', result: 'tmpfile', useRenderInContext: true });
    release = releaseCapture;
  } catch {
    return false;
  }
  try {
    await Share.share({ url: uri });
  } finally {
    release(uri);
  }
  return true;
}

export async function shareList(view: RefObject<View | null>, text: string): Promise<void> {
  if (!await sharePicture(view)) await Share.share({ message: text });
}
