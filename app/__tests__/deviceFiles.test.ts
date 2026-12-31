/** A small disk, so the move from the cache folder is tested on files and not on calls. */
const mockDisk = new Map<string, string>();
const mockFolders = new Set<string>();
const mockKeep = jest.fn();
/** Set to stop the app in the middle of the next write: the phone's file system replaces a file in place. */
const mockCrash = { next: false };

jest.mock('expo-file-system', () => {
  const path = (parts: ({ uri: string } | string)[]) => parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
  class File {
    uri: string;
    constructor(...parts: ({ uri: string } | string)[]) { this.uri = path(parts); }
    get name() { return this.uri.split('/').pop()!; }
    get exists() { return mockDisk.has(this.uri); }
    async text() { return mockDisk.get(this.uri)!; }
    textSync() { return mockDisk.get(this.uri)!; }
    write(text: string) {
      mockDisk.set(this.uri, mockCrash.next ? text.slice(0, 5) : text);
      if (mockCrash.next) throw new Error('stopped');
    }
    delete() { mockDisk.delete(this.uri); }
    move(to: { uri: string }) {
      if (mockDisk.has(to.uri)) throw new Error('exists');
      mockDisk.set(to.uri, mockDisk.get(this.uri)!);
      mockDisk.delete(this.uri);
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: ({ uri: string } | string)[]) { this.uri = path(parts); }
    get exists() { return mockFolders.has(this.uri); }
    create() { mockFolders.add(this.uri); }
    list() { return [...mockDisk.keys()].filter((uri) => uri.startsWith(`${this.uri}/`)).map((uri) => new File(uri)); }
    delete() { this.list().forEach((file) => file.delete()); mockFolders.delete(this.uri); }
  }
  return { File, Directory, Paths: { document: 'doc', cache: 'cache' } };
});
jest.mock('../modules/label-ocr', () => ({ keepOutOfBackup: (uri: string) => mockKeep(uri) }));

const load = () => {
  let files!: typeof import('../src/features/pantry/deviceFiles');
  jest.isolateModules(() => { files = require('../src/features/pantry/deviceFiles'); });
  return files;
};
const loadTripFiles = () => load().tripFiles;

beforeEach(() => {
  mockDisk.clear();
  mockFolders.clear();
  mockCrash.next = false;
  mockKeep.mockReset().mockReturnValue(true);
});

describe('the history on the phone', () => {
  it('moves out of the cache, which the phone empties by itself, and brings what was there', async () => {
    mockFolders.add('cache/trip');
    mockDisk.set('cache/trip/trip.json', 'old').set('cache/trip/a.jpg', 'photo');
    const files = loadTripFiles();
    expect(await files.read('trip.json')).toBe('old');
    expect([...mockDisk.keys()].sort()).toEqual(['doc/history/a.jpg', 'doc/history/trip.json']);
    expect(mockFolders.has('cache/trip')).toBe(false);
  });

  it('never enters the backup of the phone, also when the folder was deleted and made again', () => {
    const files = loadTripFiles();
    files.write('trip.json', '1');
    files.clear();
    mockKeep.mockClear();
    files.write('trip.json', '2');
    expect(mockKeep).toHaveBeenCalledWith('doc/history');
    expect(mockDisk.get('doc/history/trip.json')).toBe('2');
  });

  it('stays in the cache where the phone cannot leave a folder out of the backup', () => {
    mockKeep.mockReturnValue(false);
    const files = loadTripFiles();
    files.write('trip.json', '1');
    expect([...mockDisk.keys()]).toEqual(['cache/trip/trip.json']);
    expect(mockFolders.has('doc/history')).toBe(false);
  });

  it('keeps the newer file when both places have one', async () => {
    mockFolders.add('cache/trip').add('doc/history');
    mockDisk.set('cache/trip/trip.json', 'old').set('doc/history/trip.json', 'new');
    expect(await loadTripFiles().read('trip.json')).toBe('new');
  });
});

describe('the settings on the phone', () => {
  it('are still there when the app is stopped while they are written', () => {
    const { settingsFile } = load();
    settingsFile.write('{"history":"keep"}');
    settingsFile.write('{"history":"keep","light":true}');
    expect(settingsFile.read()).toBe('{"history":"keep","light":true}');
    mockCrash.next = true;
    expect(() => settingsFile.write('{"history":"keep","light":false}')).toThrow();
    // Broken settings mean "not asked yet", and the whole kept history would be deleted at the next start.
    expect(load().settingsFile.read()).toBe('{"history":"keep","light":true}');
  });

  it('are found when the app was stopped between the two files', () => {
    mockDisk.set('doc/settings.next.json', '{"history":"keep"}');
    expect(load().settingsFile.read()).toBe('{"history":"keep"}');
  });
});
