const forbiddenWords = /(?:^|[^\p{L}\p{M}\p{N}_])(güvenli|zararlı|tetikle|tedavi|önle|teşhis)/gu;

export const FORBIDDEN_ALLOWLIST_KEYS: readonly string[] = ['disclaimer'];

export function findForbidden(text: string): string[] {
  const normalized = text.normalize('NFC').toLocaleLowerCase('tr-TR');
  const matches = Array.from(normalized.matchAll(forbiddenWords), (match) => match[1]);
  return [...new Set(matches)];
}
