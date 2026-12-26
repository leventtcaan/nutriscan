import { Directory, File, Paths } from 'expo-file-system';
import type { PantryFiles } from './pantryStore';

const PHOTO_WIDTH = 600;
const folder = () => new Directory(Paths.document, 'pantry');
const file = (name: string) => new File(folder(), name);

function openFolder() {
  folder().create({ intermediates: true, idempotent: true });
}

/** A label photo is several megabytes; the shelf needs a fraction of that. */
async function shrink(uri: string): Promise<File | null> {
  try {
    // Loaded here because the import itself throws in a build without the native part. The full copy still works then.
    const { manipulateAsync, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
    const small = await manipulateAsync(uri, [{ resize: { width: PHOTO_WIDTH } }], { compress: 0.7, format: SaveFormat.JPEG });
    return new File(small.uri);
  } catch {
    return null;
  }
}

export const deviceFiles: PantryFiles = {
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
    const small = await shrink(uri);
    if (small) small.move(file(name));
    // Copied, not moved: the scan still shows the original.
    else new File(uri).copy(file(name));
  },
  uri: (name) => file(name).uri,
  clear() {
    if (folder().exists) folder().delete();
  },
};
