import { titleFrom } from '../src/features/pantry/title';

it.each([
  ['İçindekiler: Yarım yağlı inek sütü, laktaz enzimi. UHT', 'Yarım yağlı inek sütü, laktaz enzimi'],
  ['Zutaten: Zucker, Kartoffelflocken', 'Zucker, Kartoffelflocken'],
  ['BURÇAK içindekiler: Buğday unu %52 (gluten), şeker', 'Buğday unu, şeker'],
  ['sütlü çikolata (şeker, aroma verici ), fındık', 'Sütlü çikolata, fındık'],
  ['12 %, ().', 'Adsız ürün'],
  ['', 'Adsız ürün'],
])('names %s after what is in it', (text, title) => {
  expect(titleFrom(text)).toBe(title);
});

it('cuts a long name at a word', () => {
  const title = titleFrom('İçindekiler: tam yağlı pastörize edilmiş inek sütü kaynaklı peynir altı suyu tozu');
  expect(title.length).toBeLessThanOrEqual(39);
  expect(title).toMatch(/\S…$/u);
});
