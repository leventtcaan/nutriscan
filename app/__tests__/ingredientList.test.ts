import type { AnalysisResponse, Outcome } from '../src/api/types';
import { ingredientList } from '../src/features/results/ingredientList';

/** Real labels as the phone read them, with what the service made of the text. */
const labels: Record<string, { text: string; mentions: AnalysisResponse['mentions'] }> = require('./analysedLabels.json');
const word = (raw: string, outcome: Outcome = 'NOT_SUITABLE', mayContain = false) => ({ raw, name: raw, outcome, tag: null, mayContain });
const list = (name: string, words: ReturnType<typeof word>[] = []) => ingredientList({ ...labels[name], words });
const names = ({ rows }: ReturnType<typeof ingredientList>) => rows.map(({ text }) => text);
const inside = (parts: { text: string }[]) => parts.map(({ text }) => text).join('');

it('gives every ingredient its own row, with what it is made of under it', () => {
  const { rows, traces, unread } = list('muzlu');
  expect(names({ rows } as never).slice(0, 5)).toEqual(['Buğday Unu', 'Şeker', 'Bitkisel Yağ', 'Mısır Nişastası', 'Yağsız Süttozu']);
  expect(inside(rows[0].parts)).toBe('gluten');
  expect(inside(rows[2].parts)).toBe('Palm, Kanola');
  expect(traces.map(({ text }) => text)).toEqual(['yumurta', 'susam', 'fındık', 'yer fıstığı', 'antep fıstığı', 'badem']);
  expect(unread).toContain('Ayçiçek Pamuk');
});

it('keeps a layered product in layers', () => {
  const { rows } = list('gofret');
  expect(names({ rows } as never)).toEqual(['Kakaolu Krema %85', 'Gofret Yaprağı %15']);
  expect(inside(rows[1].parts)).toMatch(/^Buğday Unu \(Gluten\), Nişasta, /);
});

it('marks what decided the result, also inside another ingredient', () => {
  const { rows, traces } = list('gofret', [word('Buğday Unu'), word('badem', 'CAUTION', true)]);
  expect(rows[1].outcome).toBe('NOT_SUITABLE');
  expect(rows[1].parts.filter(({ outcome }) => outcome)).toEqual([{ text: 'Buğday Unu', outcome: 'NOT_SUITABLE' }]);
  expect(rows[0].outcome).toBeNull();
  expect(traces.filter(({ outcome }) => outcome)).toEqual([{ text: 'badem', outcome: 'CAUTION' }]);
});

it('does not invent layers when a bracket was not read', () => {
  const { rows } = list('kek');
  expect(rows.every(({ parts }) => parts.length === 0)).toBe(true);
  expect(names({ rows } as never)).toEqual(expect.arrayContaining(['Buğday Unu', 'Şeker', 'Peynir Altı Suyu Tozu', 'Sorbitol']));
  expect(new Set(names({ rows } as never)).size).toBe(rows.length);
});

it('puts broken pieces apart instead of between the ingredients', () => {
  const { rows, unread } = list('karamelli');
  expect(unread).toEqual(expect.arrayContaining(['Kalao lağı']));
  expect(names({ rows } as never).join()).not.toMatch(/Kalao|VAFLI|KARAMEL/);
  for (const name of Object.keys(labels)) {
    for (const text of names(list(name))) expect(text).not.toMatch(/[\n"•*]|^[^\p{L}\p{N}]|\s{2}/u);
  }
});

it('shows a misread word in its right spelling, but never as another food', () => {
  expect(names(list('karamelli'))).toEqual(expect.arrayContaining(['Yağsız süt tozu', 'Yağı azaltılmış kakao tozu']));
  const mentions = [{ id: 'm1', raw: 'mekanik ayrılmış hindi eti', normalized: '', kind: 'ingredient', parent_id: null, match: { method: 'fuzzy', matched_alias: 'mekanik ayrılmış piliç eti' } }] as AnalysisResponse['mentions'];
  expect(names(ingredientList({ text: '', mentions, words: [] }))).toEqual(['Mekanik ayrılmış hindi eti']);
});

it('leaves out what a record says outside its list, and names it when it decided the result', () => {
  const { text, mentions } = labels.sos;
  const record = { ingredients_text: text, shown_text: 'Glikoz şurubu, su, yağsız süt tozu', pack_statements: ['Eser miktarda gluten içerebilir.'] };
  const { rows, traces, elsewhere } = ingredientList({ text, mentions, record, words: [word('soya proteini')] });
  expect(names({ rows } as never)).toEqual(['Glikoz şurubu', 'Su', 'Yağsız süt tozu']);
  expect(traces.map(({ text: name }) => name)).toEqual(['gluten']);
  expect(elsewhere).toEqual(['soya proteini']);
});

it('does not take the heading of the warning for an ingredient', () => {
  const mentions = [
    { id: 'm1', raw: 'Mlerjen Uyarısı', normalized: '', kind: 'ingredient', parent_id: null, match: { method: 'unknown' } },
    { id: 'm2', raw: 'süt ürünleri', normalized: '', kind: 'ingredient', parent_id: 'm1', match: { method: 'exact' } },
  ] as AnalysisResponse['mentions'];
  expect(ingredientList({ text: '', mentions, words: [word('süt ürünleri')] }).rows).toEqual([{ text: 'Süt ürünleri', outcome: 'NOT_SUITABLE', parts: [] }]);
});

it('does not list a food that only the name of the product says', () => {
  const mention = (id: string, raw: string) => ({ id, raw, normalized: '', kind: 'ingredient', parent_id: null, match: { method: 'exact' } });
  const mentions = [mention('m1', 'Şeker'), mention('m2', 'gofret')] as AnalysisResponse['mentions'];
  const record = { ingredients_text: 'Şeker, pirinç unu.', pack_statements: [] };
  expect(names(ingredientList({ text: '', mentions, words: [], record }))).toEqual(['Şeker']);
  expect(ingredientList({ text: '', mentions, words: [word('gofret')], record }).elsewhere).toEqual(['gofret']);
});

describe('an ingredient named twice', () => {
  const mention = (id: string, raw: string, parent_id: string | null = null, kind = 'ingredient') => (
    { id, raw, normalized: '', kind, parent_id, match: { method: 'exact' } }) as AnalysisResponse['mentions'][number];
  const outcomes = (mentions: AnalysisResponse['mentions'], words: ReturnType<typeof word>[]) => ingredientList({ text: '', mentions, words });

  it('keeps its mark inside another ingredient, whichever of the two decided', () => {
    const mentions = [mention('0', 'krema'), mention('1', 'Süt tozu', '0'), mention('2', 'süt tozu', '0')];
    for (const raw of ['Süt tozu', 'süt tozu']) {
      expect(outcomes(mentions, [word(raw, 'CAUTION')]).rows).toMatchObject([{ outcome: 'CAUTION', parts: [{ outcome: 'CAUTION' }] }]);
    }
  });

  it('keeps the strongest mark, in a row, in a warning, and over its parts', () => {
    const both = [word('Süt tozu', 'CAUTION'), word('süt tozu', 'NOT_SUITABLE')];
    expect(outcomes([mention('1', 'Süt tozu'), mention('2', 'süt tozu')], both).rows).toMatchObject([{ outcome: 'NOT_SUITABLE' }]);
    const warned = [mention('1', 'Süt tozu', null, 'may_contain'), mention('2', 'süt tozu', null, 'may_contain')];
    expect(outcomes(warned, both.map((each) => ({ ...each, mayContain: true }))).traces).toMatchObject([{ outcome: 'NOT_SUITABLE' }]);
    expect(outcomes([mention('0', 'krema'), mention('1', 'süt tozu', '0')], [word('krema', 'CAUTION'), word('süt tozu')]).rows).toMatchObject([{ outcome: 'NOT_SUITABLE' }]);
  });
});
