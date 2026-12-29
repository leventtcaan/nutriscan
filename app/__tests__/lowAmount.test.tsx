import { render, screen } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import type { AnalysisResponse } from '../src/api/types';
import { withUnreadLines } from '../src/features/results/outcomeExplanation';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import { viewFromAnalysis } from '../src/features/results/resultsModel';
import { resetSession, updateSession } from '../src/state/session';
import { clearTrip } from '../src/state/trip';

const catalog = [{ condition_id: 'diyabet', name_tr: 'Diyabet', active_rules: 0, coverage_note_tr: '' }] as never;

/** The service's real answer for sugar against the legal "low sugar" limit. */
function answer(detail: string, outcome = 'UNVERIFIED', more: object = {}): AnalysisResponse {
  return {
    request_id: 'r', versions: {}, disclaimer: '', mentions: [],
    results: [{
      condition_id: 'diyabet', outcome, missing_inputs: ['carbohydrate_g'], unknown_mentions: [], coverage: { active_rules: 4, note_tr: 'x' },
      reasons: [{ rule_id: 'DM-03', rule_version: '1', rule_type: 'amount', outcome, detail, mention_ids: [], source: { document: 'eu-1924-2006' } }],
      ...more,
    }],
  } as unknown as AnalysisResponse;
}
const card = (response: AnalysisResponse) => {
  const view = viewFromAnalysis(response, catalog, ['diyabet']);
  return view.status === 'content' ? view.cards[0] : null;
};

beforeEach(() => {
  resetSession();
  clearTrip();
});

it.each([
  ['şekerler 0 g / 100 ml (≤ 2,5 g)', 'Şeker düşük: 0 g', '100 ml'],
  ['şekerler 3,2 g / 100 g (≤ 5 g)', 'Şeker düşük: 3,2 g', '100 g'],
])('%s reads as low sugar and stays unverified', (detail, headline, unit) => {
  const shown = card(answer(detail))!;
  expect(shown.headline).toBe(headline);
  expect(shown.limitNote).toContain(unit);
  expect(shown).toMatchObject({ outcome: 'UNVERIFIED', label: 'Doğrulanamadı' });
  expect(shown.accessibilityLabel).toBe(`Diyabet, ${headline}, Doğrulanamadı`);
});

it.each([
  ['tuz 0,1 g → sodyum 0,04 g / 100 g (≤ 0,12 g)', 'Tuz düşük: 0,1 g', 'düşük tuz'],
  ['sodyum 0,01 g / 100 ml (≤ 0,12 g)', 'Sodyum düşük: 0,01 g', 'düşük sodyum'],
])('%s is said the same way', (detail, headline, limit) => {
  const shown = card(answer(detail))!;
  expect(shown).toMatchObject({ headline, outcome: 'UNVERIFIED', label: 'Doğrulanamadı' });
  expect(shown.limitNote).toContain(limit);
});

it.each([
  ['above the limit', answer('şekerler 48 g / 100 g (> 5 g)', 'CAUTION')],
  ['a rule that has no low limit', answer('protein 0 g / 100 g (≤ 5 g)')],
  ['a word nobody could read', answer('şekerler 0 g / 100 g (≤ 5 g)', 'UNVERIFIED', { unknown_mentions: ['m1'] })],
  ['the sugar value itself missing', answer('şekerler 0 g / 100 g (≤ 5 g)', 'UNVERIFIED', { missing_inputs: ['sugars_g'] })],
  ['a product known by its name only', withUnreadLines(answer('şekerler 0 g / 100 g (≤ 5 g)'), 'name')],
])('says nothing of a low amount with %s', (_, response) => {
  expect(card(response)!.headline ?? '').not.toMatch(/düşük/);
});

it('shows the number large and the outcome right under it', async () => {
  updateSession({ selected: ['diyabet'], catalog, draft: { ingredientsText: 'su', basis: 'per_100ml', nutrition: { sugars_g: '0' } } });
  const client = { listConditions: jest.fn(), createAnalysis: jest.fn(async () => answer('şekerler 0 g / 100 ml (≤ 2,5 g)')) } as unknown as ApiClient;
  await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
  expect(await screen.findByText('Şeker düşük: 0 g')).toBeTruthy();
  expect(screen.getByText('Doğrulanamadı')).toBeTruthy();
  expect(screen.getByText(/Diyabet · Uygunluğu/)).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toContain('Engel bulunmadı');
});
