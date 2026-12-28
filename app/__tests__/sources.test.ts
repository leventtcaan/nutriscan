import { readFileSync } from 'fs';
import { join } from 'path';
import { SOURCES } from '../src/features/settings/sources';
import { hasTranslation, t } from '../src/i18n';

/** Enough CSV for these files: quoted fields may hold commas, doubled quotes and line breaks. */
function read(path: string): Record<string, string>[] {
  const text = readFileSync(join(__dirname, '../../data', path), 'utf8').replace(/^\uFEFF/u, '');
  const rows: string[][] = [[]];
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/gu)) {
    rows.at(-1)!.push(quoted?.replaceAll('""', '"') ?? plain);
    if (end !== ',') rows.push([]);
  }
  const [head, ...body] = rows.filter((row) => row.length > 1);
  return body.map((row) => Object.fromEntries(head.map((name, index) => [name, row[index]])));
}

it('lists every document a rule cites, with its registered address and a Turkish title', () => {
  const cited = new Set(read('kurallar/kurallar.csv').map(({ kaynak_id }) => kaynak_id).filter((id) => id !== 'ekip-karari'));
  const register = new Map(read('kaynaklar.csv').map(({ kaynak_id, url }) => [kaynak_id, url]));
  expect(SOURCES.rules.map(([id]) => id).sort()).toEqual([...cited].sort());
  for (const [id, url] of SOURCES.rules) expect([id, url]).toEqual([id, register.get(id)]);
  for (const [id] of [...SOURCES.rules, ...SOURCES.products]) {
    expect([id, hasTranslation(`source.${id}`)]).toEqual([id, true]);
    expect(t(`source.${id}` as 'source.fallback')).not.toContain('[..]');
  }
});
