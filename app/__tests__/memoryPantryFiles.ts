import type { PantryFiles } from '../src/features/pantry/pantryStore';

/** Files in memory. Like the phone, moving onto an existing file fails. `failAt` stops at the n-th change, as a crash would. */
export function memoryFiles(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const control = { failAt: Infinity, changes: 0 };
  function change() {
    control.changes += 1;
    if (control.changes >= control.failAt) throw new Error('storage failure');
  }
  const api: PantryFiles = {
    list: () => [...files.keys()],
    async read(name) { return files.get(name) ?? null; },
    write(name, text) { change(); files.set(name, text); },
    move(from, to) {
      change();
      if (files.has(to)) throw new Error(`${to} exists`);
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    remove(name) { change(); files.delete(name); },
    async savePhoto(uri, name) { change(); files.set(name, `copy of ${uri}`); },
    uri: (name) => `file:///pantry/${name}`,
    clear() { change(); files.clear(); },
  };
  return { api, files, control };
}
