import type { AnalysisResponse } from '../src/api/types';
import { productFacts } from '../src/features/results/productFacts';

const mention = (concept_id: string | null, more: object = {}, method = concept_id ? 'exact' : 'unknown') => (
  { id: String(Math.random()), raw: 'x', kind: 'ingredient', parent_id: null, match: { concept_id, method }, ...more }) as unknown as AnalysisResponse['mentions'][number];
const facts = (mentions: AnalysisResponse['mentions']) => (
  Object.fromEntries(productFacts({ mentions }).map(({ key, value }) => [key, value])));

it('counts each additive once, and only the ingredients of the product itself', () => {
  const inside = mention('E471', { parent_id: 'm1' });
  expect(facts([mention('en:sugar'), mention('E322'), inside, mention('E471'), mention('E102', { kind: 'may_contain' })]))
    .toEqual({ additives: '2', ingredients: '3' });
});

it('never counts ingredients, or zero additives, beside a word it could not read', () => {
  expect(facts([mention('en:sugar'), mention(null)])).toEqual({});
  expect(facts([mention('E322'), mention(null)])).toMatchObject({ additives: '1+' });
  expect(facts([mention('en:sugar'), mention('en:salt')])).toMatchObject({ additives: '0' });
});

it('says nothing about a product nobody read', () => {
  expect(facts([mention(null, {}, 'noise')])).toEqual({});
});
