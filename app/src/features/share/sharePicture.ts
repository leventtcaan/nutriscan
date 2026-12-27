import type { RefObject } from 'react';
import { Platform, Share, type View } from 'react-native';

/** The picture is drawn on the phone and its file is removed once the share sheet closes. False when it cannot be made. */
async function sharePicture(view: RefObject<View | null>): Promise<boolean> {
  // React Native's own share sheet takes a file only on iOS.
  if (Platform.OS !== 'ios') return false;
  let picture: import('expo-file-system').File;
  try {
    // Loaded here because the import itself throws in a build without the native part.
    const { captureRef } = require('react-native-view-shot') as typeof import('react-native-view-shot');
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const drawn = new File(await captureRef(view, { format: 'png', result: 'tmpfile', useRenderInContext: true }));
    // iOS ignores the capture's own `fileName`. The receiver sees this name: it says what the file is, and never whose.
    picture = new File(Paths.cache, 'alisveris-listesi.png');
    if (picture.exists) picture.delete();
    drawn.move(new File(picture.uri));
  } catch {
    return false;
  }
  try {
    await Share.share({ url: picture.uri });
  } finally {
    picture.delete();
  }
  return true;
}

export async function shareList(view: RefObject<View | null>, text: string): Promise<void> {
  if (!await sharePicture(view)) await Share.share({ message: text });
}
