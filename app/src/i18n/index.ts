import tr from './tr.json';

export type TrKey = keyof typeof tr;

export function t(key: TrKey, params?: Record<string, string | number>): string {
  if (!Object.hasOwn(tr, key)) {
    throw new Error(`Unknown translation key: ${key}`);
  }

  return tr[key].replace(/\{([^{}]+)\}/g, (placeholder, name: string) => (
    params && Object.hasOwn(params, name) ? String(params[name]) : placeholder
  ));
}
