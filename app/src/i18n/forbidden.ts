// Stems stop before the vowel that Turkish suffixes change (tetikle-r / tetikli-yor, önle-r / önlü-yor).
const forbiddenWords = /(?:^|[^\p{L}\p{M}\p{N}_])(güvenli|zararlı|tetikl|tedavi|önl|teşhis)/gu;

export const FORBIDDEN_ALLOWLIST_KEYS: readonly string[] = ['disclaimer', 'information.disclaimer'];

export function findForbidden(text: string): string[] {
  const normalized = text.normalize('NFC').toLocaleLowerCase('tr-TR');
  const matches = Array.from(normalized.matchAll(forbiddenWords), (match) => match[1]);
  return [...new Set(matches)];
}
