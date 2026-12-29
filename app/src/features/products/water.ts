import type { KnownProduct } from '../../api/types';

const WATER = new Set(['su', 'içme suyu', 'doğal kaynak suyu']);

/** Water is one ingredient with that name, so its pack has no list (Gıda Etiketleme Yönetmeliği md. 22): nothing to photograph. */
export const isWater = ({ ingredients_text: text }: Pick<KnownProduct, 'ingredients_text'>) => (
  WATER.has((text ?? '').toLocaleLowerCase('tr-TR').replace(/[.\s]+/gu, ' ').trim()));
