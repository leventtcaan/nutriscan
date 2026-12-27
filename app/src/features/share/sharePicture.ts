import type { RefObject } from 'react';
import { Platform, Share, type View } from 'react-native';

let count = 0;

/** The picture is drawn on the phone and removed once the share sheet closes. False when it cannot be made. */
export async function sharePicture(view: RefObject<View | null>, fileName: string): Promise<boolean> {
  // React Native's own share sheet takes a file only on iOS.
  if (Platform.OS !== 'ios') return false;
  let folder: import('expo-file-system').Directory;
  let uri: string;
  try {
    // Loaded here because the import itself throws in a build without the native part.
    const { captureRef } = require('react-native-view-shot') as typeof import('react-native-view-shot');
    const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const drawn = new File(await captureRef(view, { format: 'png', result: 'tmpfile', useRenderInContext: true }));
    try {
      // A folder of its own, so another share can never replace or delete this file.
      folder = new Directory(Paths.cache, `share-${Date.now()}-${count++}`);
      folder.create();
      // iOS ignores the capture's own `fileName`. The receiver sees this name: it says what the file is, never whose.
      const picture = new File(folder, fileName);
      drawn.move(picture);
      uri = picture.uri;
    } catch (error) {
      if (drawn.exists) drawn.delete();
      throw error;
    }
  } catch {
    return false;
  }
  try {
    await Share.share({ url: uri });
  } finally {
    folder.delete();
  }
  return true;
}

export async function shareList(view: RefObject<View | null>, text: string): Promise<void> {
  if (!await sharePicture(view, 'alisveris-listesi.png')) await Share.share({ message: text });
}
