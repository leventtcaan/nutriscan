import { t } from '../../i18n';

const LONGEST = 38;

/**
 * What to call a product nobody named: the first things on its label ("Yarım yağlı inek sütü, laktoz"). "3. ürün" would
 * say nothing about which one it is.
 */
export function titleFrom(ingredientsText: string): string {
  const parts = ingredientsText.normalize('NFC').replace(/\s+/gu, ' ')
    .replace(/^.{0,60}?(?:[iİıI][çc]indekiler|ingr[eé]dient\p{L}*|zutaten|składniki)\s*:?/iu, '')
    .replace(/\([^()]*\)?|\[[^[\]]*\]?|%\s*[\d.,]+|[\d.,]+\s*%/gu, ' ')
    .split(/[,;.:()[\]*]/u)
    .map((part) => part.replace(/\s+/gu, ' ').trim())
    .filter((part) => /\p{L}{2}/u.test(part));
  const text = parts.slice(0, 2).join(', ');
  if (!text) return t('save.unnamed');
  const short = text.length > LONGEST ? `${text.slice(0, LONGEST).replace(/[\s,]+\S*$/u, '')}…` : text;
  return short.charAt(0).toLocaleUpperCase('tr-TR') + short.slice(1);
}
