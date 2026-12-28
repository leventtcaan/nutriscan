import type { AnalysisResponse } from '../src/api/types';
import { productFacts } from '../src/features/results/productFacts';
import { emptyDraft } from '../src/state/session';

const mention = (concept_id: string | null, more: object = {}, method = concept_id ? 'exact' : 'unknown') => (
  { id: String(Math.random()), raw: 'x', kind: 'ingredient', parent_id: null, match: { concept_id, method }, ...more }) as unknown as AnalysisResponse['mentions'][number];
const facts = (mentions: AnalysisResponse['mentions'], draft: object = {}) => (
  Object.fromEntries(productFacts({ ...emptyDraft, ...draft }, { mentions }).map(({ key, value, note, share }) => [key, [value, note, share]])));

it('says the numbers of the label with their unit', () => {
  expect(facts([], { basis: 'per_100ml', nutrition: { sugars_g: '10,5', salt_g: '0' } }))
    .toEqual({ sugars_g: ['10,5 g', '100 ml\'de', 10.5], salt_g: ['0 g', '100 ml\'de', 0] });
});

it('counts each additive once, and only the ingredients of the product itself', () => {
  const inside = mention('E471', { parent_id: 'm1' });
  expect(facts([mention('en:sugar'), mention('E322'), inside, mention('E471'), mention('E102', { kind: 'may_contain' })]))
    .toEqual({ additives: ['2', null, null], ingredients: ['3', null, null] });
});

it('never counts ingredients, or zero additives, beside a word it could not read', () => {
  expect(facts([mention('en:sugar'), mention(null)])).toEqual({});
  expect(facts([mention('E322'), mention(null)])).toMatchObject({ additives: ['1+', null, null] });
  expect(facts([mention('en:sugar'), mention('en:salt')])).toMatchObject({ additives: ['0', null, null] });
});

it('says nothing about a product nobody read', () => {
  expect(facts([mention(null, {}, 'noise')])).toEqual({});
});
