import tr from './tr.json';

export type TrKey = keyof typeof tr;

export function hasTranslation(key: string): key is TrKey {
  return Object.hasOwn(tr, key);
}

export function t(key: TrKey, params?: Record<string, string | number>): string {
  if (!hasTranslation(key)) {
    throw new Error(`Unknown translation key: ${key}`);
  }

  return tr[key].replace(/\{([^{}]+)\}/g, (placeholder, name: string) => (
    params && Object.hasOwn(params, name) ? String(params[name]) : placeholder
  ));
}
