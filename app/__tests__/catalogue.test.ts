import golden from '../../tests/golden/front-matching.json';
import { type Catalogue, createMatcher, oneLetterOff } from '../src/features/products/catalogue';

const match = createMatcher(golden.catalogue as Catalogue);

it.each(golden.fronts.map(({ text, found }) => [text, found] as const))('finds what the service finds on %j', (text, found) => {
  expect(match(text).map(({ barcode, sure }) => [barcode, sure])).toEqual(found);
});

it.each([
  ['gofret', 'gofret', true], ['gofnet', 'gofret', true], ['gofet', 'gofret', true], ['gofrret', 'gofret', true], ['gforet', 'gofret', true],
  ['gofnot', 'gofret', false], ['gof', 'gofret', false], ['kraker', 'gofret', false],
])('%s ~ %s: %s', (a, b, near) => {
  expect(oneLetterOff(a, b)).toBe(near);
  expect(oneLetterOff(b, a)).toBe(near);
});
