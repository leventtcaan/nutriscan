import { findForbidden } from './forbidden';

const internalReference = /AGENTS\.md|\bFR-|\beu-/iu;
const internalDetail = /kural yok\)|kapsam dışı\)|→ kullanıcıdan istenir/iu;

export function displayText(text?: string | null): string | null {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  if (!value || internalReference.test(value) || internalDetail.test(value) || findForbidden(value).length > 0) {
    return null;
  }
  return value;
}

export function displaySentence(text: string): string {
  const capitalized = text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1);
  return /[.!?…]$/u.test(capitalized) ? capitalized : `${capitalized}.`;
}

/** "süt, yumurta ve soya" */
export function listed(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ve ${items.at(-1)}`;
}
