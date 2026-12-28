import { Directory, File, Paths } from 'expo-file-system';
import type { SettingsFile } from '../../state/settings';
import type { PantryFiles } from './pantryStore';

/** A label photo is several megabytes; the shelf needs a fraction of that. */
async function shrink(uri: string, width: number): Promise<File | null> {
  try {
    // Loaded here because the import itself throws in a build without the native part. The full copy still works then.
    const { manipulateAsync, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
    const small = await manipulateAsync(uri, [{ resize: { width } }], { compress: 0.7, format: SaveFormat.JPEG });
    return new File(small.uri);
  } catch {
    return null;
  }
}

function filesIn(folder: () => Directory, photoWidth: number): PantryFiles {
  const file = (name: string) => new File(folder(), name);
  const openFolder = () => folder().create({ intermediates: true, idempotent: true });
  return {
    list: () => (folder().exists ? folder().list().filter((entry) => entry instanceof File).map(({ name }) => name) : []),
    read: async (name) => (file(name).exists ? file(name).text() : null),
    write(name, text) {
      openFolder();
      file(name).write(text);
    },
    move: (from, to) => file(from).move(file(to)),
    remove: (name) => file(name).delete(),
    async savePhoto(uri, name) {
      openFolder();
      const small = await shrink(uri, photoWidth);
      if (small) small.move(file(name));
      // Copied, not moved: the scan still shows the original.
      else new File(uri).copy(file(name));
    },
    uri: (name) => file(name).uri,
    clear() {
      if (folder().exists) folder().delete();
    },
  };
}

export const deviceFiles = filesIn(() => new Directory(Paths.document, 'pantry'), 600);

/** Today's scans. The cache folder is not part of the phone's backup. Larger photos: the words are marked on them again. */
export const tripFiles = filesIn(() => new Directory(Paths.cache, 'trip'), 1400);

/** The list of product names; the phone may drop it, it is downloaded again. */
export const catalogueFiles = filesIn(() => new Directory(Paths.cache, 'catalogue'), 0);

const settings = () => new File(Paths.document, 'settings.json');
export const settingsFile: SettingsFile = {
  read: () => (settings().exists ? settings().textSync() : null),
  write: (text) => settings().write(text),
};
