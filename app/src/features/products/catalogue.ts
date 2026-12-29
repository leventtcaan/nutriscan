/**
 * Knows a product by the words on its front, on the phone: the name list is downloaded once a day, the words are never
 * sent. The rules and numbers are those of the service (service/nutriscan/products/find.py, where they are explained);
 * tests/golden/front-matching.json keeps the two alike.
 */
export interface Catalogue {
  /** Barcode, name, brand. */
  products: [string, string | null, string | null][];
  /** Words in the names that only say a food. */
  foods: string[];
}

export interface Named {
  barcode: string;
  name: string | null;
  brand: string | null;
  /** Nearly the whole name stands on the package, and the package promises nothing more ("laktozsuz"). */
  sure: boolean;
}

const MAX_FOUND = 3;
const MIN_NAME_SHARE = 0.6;
const SURE_NAME_SHARE = 0.8;
const FRONT_LINES = 12;
const BIG_LINES = 4;
const MIN_WORDS = 2;
const MIN_MISREAD_LETTERS = 5;
const MIN_STEM = 4;
const MAX_ENDING = 4;
const MISREAD = 0.9;
const ENDING = 0.85;
const UNSAID = 0.5;
const UNNAMED = 0.5;
const MIN_BRAND_PRODUCTS = 2;
const PROMISED = /^(?:gluten|laktoz|sut|seker|yumurta|tuz)s[iu]z$/u;
const NOT_A_NAME = new Set(['gr', 'kg', 'ml', 'lt', 'cl', 'li', 'lu', 'adet', 'paket', 'pet', 'net', 've', 'ile', 'the']);

/** "sekersiz" is no ending of "sekerli". */
const PROMISE = /s[iu]z$/u;

/** Lower case without Turkish letters or accents: "IŞIL Nestlé" → "isil nestle". */
function words(text: string | null): Set<string> {
  const plain = (text ?? '').replace(/[Iİ]/gu, 'i').toLowerCase().replace(/ı/gu, 'i').normalize('NFD').replace(/\p{M}/gu, '');
  return new Set((plain.match(/\p{L}{2,}/gu) ?? []).filter((word) => !NOT_A_NAME.has(word)));
}

/** True when the two are the same after leaving out at most one letter of each. */
export function oneLetterOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const restA = a.slice(start, endA);
  const restB = b.slice(start, endB);
  if (restA.length !== restB.length) return restA.length + restB.length === 1;
  return restA.length < 2 || restA.slice(1) === restB.slice(0, -1) || restA.slice(0, -1) === restB.slice(1);
}

const sum = (items: Iterable<string>, value: (item: string) => number) => {
  let total = 0;
  for (const item of items) total += value(item);
  return total;
};

function push<Key, Item>(lists: Map<Key, Item[]>, key: Key, item: Item): void {
  const list = lists.get(key);
  if (list) list.push(item);
  else lists.set(key, [item]);
}

/** True when `name` holds a word that `record` lacks: "Laktozsuz süt" is another product than "Süt". */
export function saysMore(name: string, record: string): boolean {
  const known = [...words(record)];
  return [...words(name)].some((word) => !known.some((other) => other === word || oneLetterOff(other, word)
    || (word.length >= MIN_STEM && other.slice(0, MIN_STEM) === word.slice(0, MIN_STEM) && Math.abs(other.length - word.length) <= MAX_ENDING && !PROMISE.test(word) && !PROMISE.test(other))));
}

export type Matcher = (text: string) => Named[];

export function createMatcher({ products, foods: foodWords }: Catalogue): Matcher {
  const rows = products.map(([barcode, name, brand]) => {
    const brandWords = words(brand);
    return { barcode, name, brand, brandWords, all: new Set([...words(name), ...brandWords]), whole: 0 };
  });
  /** The products each word is on; also how rare the word is. */
  const on = new Map<string, number[]>();
  const brandCount = new Map<string, number>();
  rows.forEach(({ all, brandWords }, index) => {
    for (const word of all) push(on, word, index);
    if (brandWords.size === 1) for (const word of brandWords) brandCount.set(word, (brandCount.get(word) ?? 0) + 1);
  });
  const foods = new Set(foodWords);
  const weight = new Map([...on].map(([word, { length }]) => [word, Math.log(1 + rows.length / length)]));
  const weigh = (word: string) => weight.get(word) ?? 0;
  for (const row of rows) row.whole = sum(row.all, weigh);
  const brands = new Set([...brandCount].filter(([word, count]) => count >= MIN_BRAND_PRODUCTS && !foods.has(word)).map(([word]) => word));
  const byLength = new Map<number, string[]>();
  const stems = new Map<string, string[]>();
  for (const word of weight.keys()) {
    push(byLength, word.length, word);
    if (word.length >= MIN_STEM) push(stems, word.slice(0, MIN_STEM), word);
  }

  /** Our words that stand on the package, and how sure that is. */
  function onPackage(printed: Set<string>): Map<string, number> {
    const found = new Map<string, number>();
    const add = (word: string, sure: number) => found.set(word, Math.max(found.get(word) ?? 0, sure));
    for (const word of printed) {
      for (const known of word.length >= MIN_STEM ? stems.get(word.slice(0, MIN_STEM)) ?? [] : []) {
        const [short, long] = word.length < known.length ? [word, known] : [known, word];
        if (long.startsWith(short) && long.length - short.length <= MAX_ENDING) add(known, ENDING);
      }
      for (let length = Math.max(MIN_MISREAD_LETTERS, word.length - 1); word.length >= MIN_MISREAD_LETTERS && length <= word.length + 1; length++) {
        for (const known of byLength.get(length) ?? []) if (oneLetterOff(word, known)) add(known, MISREAD);
      }
      if (weight.has(word)) add(word, 1);
    }
    return found;
  }

  return (text) => {
    const lines = text.split('\n').slice(0, FRONT_LINES);
    const printed = words(lines.join('\n'));
    const found = onPackage(printed);
    const large = [...words(lines.slice(0, BIG_LINES).join('\n'))].filter((word) => weight.has(word));
    const otherBrands = [...printed].filter((word) => brands.has(word));
    const promised = [...printed].filter((word) => PROMISED.test(word));
    const best: { score: number; row: typeof rows[number]; sure: boolean; common: string[] }[] = [];
    const shared = new Map<number, string[]>();
    for (const word of found.keys()) for (const index of on.get(word) ?? []) push(shared, index, word);
    for (const [index, common] of shared) {
      const row = rows[index];
      if (common.length < MIN_WORDS || !common.some((word) => !foods.has(word) || row.brandWords.has(word))) continue;
      if (otherBrands.some((word) => !row.all.has(word))) continue;
      const matched = sum(common, (word) => weigh(word) * found.get(word)!);
      const { whole } = row;
      if (matched < MIN_NAME_SHARE * whole) continue;
      const score = matched - UNSAID * (whole - matched) - UNNAMED * sum(large.filter((word) => !row.all.has(word)), weigh);
      best.push({ score: Math.round(score * 1e6), row, common, sure: matched >= SURE_NAME_SHARE * whole && promised.every((word) => row.all.has(word)) });
    }
    /** The printed words of the sure ones so far. */
    const said: string[][] = [];
    return best.sort((a, b) => b.score - a.score || (a.row.barcode < b.row.barcode ? 1 : -1)).slice(0, MAX_FOUND)
      .map(({ row, common, sure: whole }) => {
        // "Meyveli" stands on the package and in a better name, "kakaolu" only in this one: its sister, not this product.
        const unsaid = [...row.all].some((word) => !row.brandWords.has(word) && !common.includes(word));
        const sure = whole && !(unsaid && said.some((other) => other.some((word) => !row.all.has(word))));
        if (sure) said.push(common);
        return { barcode: row.barcode, name: row.name, brand: row.brand, sure };
      });
  };
}
