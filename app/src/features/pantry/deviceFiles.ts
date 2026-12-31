import { Directory, File, Paths } from 'expo-file-system';
import { keepOutOfBackup } from '../../../modules/label-ocr';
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

/** `made` runs whenever the folder may be a new one. */
function filesIn(folder: () => Directory, photoWidth: number, made?: (folder: Directory) => void): PantryFiles {
  const file = (name: string) => new File(folder(), name);
  const openFolder = () => {
    folder().create({ intermediates: true, idempotent: true });
    made?.(folder());
  };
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

const inCache = () => new Directory(Paths.cache, 'trip');
let history: Directory | null = null;

/**
 * What was looked at may stay for weeks, and the phone empties its cache folder when it needs room. So it stands beside the
 * kept products, but outside the phone's backup: only what the user kept goes there (privacy.staysBody). Where a folder
 * cannot be left out of the backup, it stays in the cache.
 */
function historyFolder(): Directory {
  if (history) return history;
  history = inCache();
  try {
    const lasting = new Directory(Paths.document, 'history');
    const before = lasting.exists;
    lasting.create({ intermediates: true, idempotent: true });
    if (!keepOutOfBackup(lasting.uri) && !before) {
      lasting.delete();
      return history;
    }
    history = lasting;
    if (inCache().exists) {
      for (const entry of inCache().list()) {
        const target = new File(lasting, entry.name);
        if (entry instanceof File && !target.exists) entry.move(target);
      }
      inCache().delete();
    }
  } catch {
    // The folder chosen so far is used.
  }
  return history;
}

/** The products looked at. Larger photos: the words are marked on them again. */
export const tripFiles = filesIn(historyFolder, 1400, ({ uri }) => { if (uri !== inCache().uri) keepOutOfBackup(uri); });

/** The list of product names; the phone may drop it, it is downloaded again. */
export const catalogueFiles = filesIn(() => new Directory(Paths.cache, 'catalogue'), 0);

const settings = () => new File(Paths.document, 'settings.json');
const nextSettings = () => new File(Paths.document, 'settings.next.json');
/** Written beside the old ones and then put in their place: half a file would read as "history not kept" and delete it. */
export const settingsFile: SettingsFile = {
  // Without the old file the app was stopped between the last two steps, and the new one is complete.
  read: () => [settings(), nextSettings()].find(({ exists }) => exists)?.textSync() ?? null,
  write(text) {
    nextSettings().write(text);
    if (settings().exists) settings().delete();
    nextSettings().move(settings());
  },
};
