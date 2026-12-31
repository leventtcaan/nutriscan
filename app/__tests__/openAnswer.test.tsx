import { act, render, screen, waitFor } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import type { AnalysisResponse, WordMeaning } from '../src/api/types';
import { openAnswer, worstOpen } from '../src/features/results/openAnswer';
import { withUnreadLines } from '../src/features/results/outcomeExplanation';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import { viewFromAnalysis } from '../src/features/results/resultsModel';
import { badge, BadgeLine } from '../src/features/pantry/badge';
import { evaluator } from '../src/features/pantry/evaluations';
import type { Product } from '../src/features/pantry/pantryStore';
import { ingredientList } from '../src/features/results/ingredientList';
import { viewFromWhy } from '../src/features/why/whyModel';
import type { Person } from '../src/state/people';
import { askInBackground, askWords, forgetWords, uncertainWords } from '../src/features/results/wordStore';
import { t } from '../src/i18n';
import { updateSession } from '../src/state/session';
import { findForbidden } from '../src/i18n/forbidden';

type Mention = AnalysisResponse['mentions'][number];
const mention = (raw: string, method = 'exact', extra: object = {}): Mention => ({
  id: raw, raw, normalized: raw, kind: 'ingredient', parent_id: null,
  match: { concept_id: ['unknown', 'abstain', 'ambiguous'].includes(method) ? null : `en:${raw}`, method, score: method === 'fuzzy' ? 0.92 : 1, ...(['exact', 'e_code'].includes(method) && { possible_sources: [] }), ...extra },
}) as unknown as Mention;
const open = (condition_id: string, extra: object = {}) => ({
  condition_id, outcome: 'UNVERIFIED', outcome_label_tr: 'Doğrulanamadı', missing_inputs: [], unknown_mentions: [], open_questions: [],
  coverage: { active_rules: 3, note_tr: '' }, research: [],
  reasons: [{ rule_id: 'X-03', rule_version: '1', rule_type: 'default', outcome: 'UNVERIFIED', detail: 'Etikette görünmüyor. (varsayılan)', mention_ids: [], source: { document: 'ekip-karari' } }],
  ...extra,
});
const response = (mentions: Mention[], ...results: object[]) => ({ mentions, results, disclaimer: '' }) as unknown as AnalysisResponse;
const milk = (mentions: Mention[], extra?: object) => openAnswer(response(mentions, open('sut_alerjisi', extra)).results[0], mentions, (field) => field);
const meaning = (word: string, sources?: WordMeaning['sources'], known = true) => ({ word, known, name_tr: word, kind: 'ingredient', sources }) as WordMeaning;
const teller = (...rows: WordMeaning[]) => ({
  explainWords: jest.fn(async (words: readonly string[]) => words.map((word) => rows.find((row) => row.word === word) ?? { word, known: false })),
}) as unknown as ApiClient;

beforeEach(forgetWords);

describe('"listede yok"', () => {
  it('is said when our own list settles every word', () => {
    expect(milk([mention('un'), mention('su')])).toMatchObject({ kind: 'absent', headline: 'Süt listede yok', placed: [] });
  });

  it('needs the meaning of every other word, one that was only similar included', async () => {
    const mentions = [mention('un'), mention('guar gum', 'unknown'), mention('sekr', 'fuzzy')];
    expect(milk(mentions)).toMatchObject({ kind: 'open' });
    await askWords(['guar gum'], teller(meaning('guar gum', [])));
    expect(milk(mentions)).toMatchObject({ kind: 'open' });
    await askWords(['sekr'], teller(meaning('sekr', [])));
    expect(milk(mentions)).toMatchObject({ kind: 'absent', placed: ['guar gum', 'sekr'] });
  });

  it.each([
    ['a word nobody knew', () => meaning('x krema', [], false)],
    ['a word without a word on its sources', () => meaning('x krema')],
  ])('is not said with %s', async (_, row) => {
    await askWords(['x krema'], teller({ ...row(), ...(row().known ? {} : { sources: undefined }) }));
    expect(milk([mention('un'), mention('x krema', 'unknown')])).toMatchObject({ kind: 'open' });
  });

  it('is not said when lines of the photo are missing, nothing was recognised, or a word is too long to ask about', () => {
    const mentions = [mention('un')];
    const [partial] = withUnreadLines(response(mentions, open('sut_alerjisi')), 'photo').results;
    expect(openAnswer(partial, mentions, String)).toBeNull();
    expect(milk([mention('guar gum', 'unknown')])).toBeNull();
    expect(milk([mention('un'), mention('a'.repeat(61), 'unknown')])).toMatchObject({ kind: 'open' });
    expect(milk([mention('un')], { unknown_mentions: ['gone'] })).toBeNull();
  });

  it('does not skip an additive that is only a code: E1105 comes from egg', () => {
    expect(openAnswer(open('yumurta_alerjisi') as never, [mention('un'), mention('1105', 'noise')], String)).toMatchObject({ kind: 'open' });
    for (const code of ['E1105', 'e 1105', 'E-1105', 'INS 1105', '1105', '150d', '472 e', 'y u m u r t a']) {
      expect(openAnswer(open('yumurta_alerjisi') as never, [mention('un'), mention(code, 'unknown')], String)).toMatchObject({ kind: 'open' });
    }
    expect(openAnswer(open('yumurta_alerjisi') as never, [mention('un'), mention('% 12', 'unknown')], String)).toMatchObject({ kind: 'absent' });
  });

  it('is stopped by a recognised word that can come from it though no rule fired, and by one nobody classified', () => {
    expect(milk([mention('mısır'), mention('beyaz çikolata', 'exact', { possible_sources: ['milk'] })])).toMatchObject({ kind: 'possible', headline: 'Süt olabilir', placed: [] });
    expect(milk([mention('mısır'), mention('skyr', 'exact', { possible_sources: undefined })])).toMatchObject({ kind: 'open' });
    // The heading of a group of additives is no ingredient of its own.
    expect(milk([mention('mısır'), mention('koruyucu', 'function_label', { possible_sources: ['milk'] })])).toMatchObject({ kind: 'absent' });
  });

  it('never says "glutensiz" is missing when the label claims it', () => {
    const mentions = [mention('mısır')];
    const claim = { rule_id: 'CEL-03', rule_version: '1', rule_type: 'claim', outcome: 'NO_ISSUE_FOUND', detail: '', mention_ids: [], source: { document: 'x' } };
    const said = (reasons: object[]) => openAnswer(open('colyak', { reasons: [...open('colyak').reasons, ...reasons] }) as never, mentions, String)?.line;
    expect(said([])).toContain('“glutensiz”');
    expect(said([claim])).toBe(t('open.absentLine'));
    const [record] = withUnreadLines(response(mentions, open('colyak', { outcome: 'NO_ISSUE_FOUND', reasons: [claim] })), 'record').results;
    expect(openAnswer(record, mentions, String)?.line).not.toContain('“glutensiz”');
  });

  it('says of a record that it rests on one', () => {
    const mentions = [mention('un')];
    const [kept] = withUnreadLines(response(mentions, open('sut_alerjisi')), 'record').results;
    expect(openAnswer(kept, mentions, String)?.line).toContain(t('open.fromRecord'));
  });
});

it('a word that can come from it is named, and never changes the outcome', async () => {
  await askWords(['laktalbumin'], teller(meaning('laktalbumin', ['milk'])));
  const mentions = [mention('un'), mention('laktalbumin', 'unknown')];
  const answer = milk(mentions);
  expect(answer).toMatchObject({ kind: 'possible', headline: 'Süt olabilir' });
  expect(answer?.line).toContain('laktalbumin');
  const view = viewFromAnalysis(response(mentions, open('sut_alerjisi')), [], ['sut_alerjisi']);
  expect(view.status === 'content' && view.cards[0]).toMatchObject({ outcome: 'UNVERIFIED', label: 'Doğrulanamadı' });
});

it('what is least settled comes first and speaks for a person', async () => {
  await askWords(['krokan'], teller(meaning('krokan', ['tree_nut'])));
  const mentions = [mention('un'), mention('krokan', 'unknown')];
  const answer = response(mentions, open('sut_alerjisi'), open('sert_kabuklu_alerjisi'));
  const view = viewFromAnalysis(answer, [], ['sut_alerjisi', 'sert_kabuklu_alerjisi']);
  expect(view.status === 'content' && view.cards.map(({ conditionId }) => conditionId)).toEqual(['sert_kabuklu_alerjisi', 'sut_alerjisi']);
  expect(worstOpen(answer.results, mentions, String)?.kind).toBe('possible');
  expect(worstOpen([{ ...answer.results[0], outcome: 'CAUTION' }, answer.results[1]], mentions, String)).toBeNull();
});

it('asks for the words alone, each once, and not again after a failure until a screen opens', async () => {
  const client = teller(meaning('guar gum', []));
  await Promise.all([askWords(['guar gum'], client), askWords(['guar gum'], client)]);
  await askWords(['guar gum'], client);
  expect(jest.mocked(client.explainWords!).mock.calls).toEqual([[['guar gum']]]);
  const down = { explainWords: jest.fn().mockRejectedValue(new Error('x')) } as unknown as ApiClient;
  await askWords(['pul biber'], down);
  await askWords(['pul biber'], down);
  expect(down.explainWords).toHaveBeenCalledTimes(1);
  const other = teller(meaning('sirke', []));
  await askWords(['1105', 'a'.repeat(61), 'sirke'], other);
  expect(jest.mocked(other.explainWords!).mock.calls).toEqual([[['sirke']]]);
  expect(uncertainWords([mention('12 %', 'unknown'), mention('un')])).toEqual([]);
});

it('the screen says it large as soon as the words are known, with the outcome under it', async () => {
  let tell: (rows: WordMeaning[]) => void = () => {};
  const client = {
    listConditions: jest.fn(), createAnalysis: jest.fn(async () => response([mention('un'), mention('guar gum', 'unknown')], open('sut_alerjisi'))),
    explainWords: jest.fn(() => new Promise((done) => { tell = done; })),
  } as unknown as ApiClient;
  updateSession({ people: [], personId: null, personName: null, selected: ['sut_alerjisi'], draft: { ingredientsText: 'un, guar gum', basis: 'per_100g', nutrition: {} } });
  await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
  expect(await screen.findByText(t('open.asking'))).toBeTruthy();
  await act(async () => tell([meaning('guar gum', [])]));
  await waitFor(() => expect(screen.getByText('Süt listede yok')).toBeTruthy());
  expect(screen.getByText('Doğrulanamadı')).toBeTruthy();
  expect(screen.queryByText('Engel bulunmadı')).toBeNull();
});

it('"Neden?" asks for no word that is already explained', async () => {
  const question = { kind: 'unread', outcome: 'NOT_SUITABLE', mention_ids: ['guar gum'] };
  const result = open('sut_alerjisi', { open_questions: [question] });
  const mentions = [mention('un'), mention('guar gum', 'unknown')];
  const why = () => viewFromWhy(response(mentions, result), 'sut_alerjisi', []);
  expect(why()).toMatchObject({ absent: false, asking: [expect.stringContaining('guar gum')] });
  await askWords(['guar gum'], teller(meaning('guar gum', [])));
  expect(why()).toMatchObject({ absent: true, headline: 'Süt listede yok', asking: [], placed: ['guar gum'], outcome: 'UNVERIFIED' });
});

it('on a shelf each reason stands with the people it is about', async () => {
  const people = [
    { id: 'a', name: 'Elif', color: '#000', conditions: ['sut_alerjisi'] }, { id: 'b', name: 'Kerem', color: '#000', conditions: ['soya_alerjisi'] },
  ] as unknown as Person[];
  await askWords(['lesitin'], teller(meaning('lesitin', ['soy'])));
  const product = { id: 'p', name: 'Kraker', shelf: 'buy', checkedAt: 1, ingredientsText: 'un, lesitin', basis: 'per_100g', nutrition: {}, complete: true, photo: null } as unknown as Product;
  const conditions = ['sut_alerjisi', 'soya_alerjisi'];
  const answer = response([mention('un'), mention('lesitin', 'unknown')], open('sut_alerjisi'), open('soya_alerjisi'));
  evaluator.learn(product, conditions, answer);
  const shown = badge(product, people, conditions);
  expect(shown).toMatchObject({ outcome: 'UNVERIFIED', everyone: false, open: { kind: 'possible', headline: 'Soya olabilir' }, why: 'Listede yok: Elif' });
  expect(shown.people.map(({ name }) => name)).toEqual(['Kerem']);
  expect(badge(product, people.slice(0, 1), conditions)).toMatchObject({ everyone: true, open: { kind: 'absent' }, why: t('open.absentLine') });
  // A row says what is not listed; the remark that would be cut in the middle is on the product's page.
  await render(<BadgeLine badge={badge(product, people.slice(0, 1), conditions)} />);
  const hidden = { includeHiddenElements: true };
  expect(screen.getByText('Süt listede yok', hidden)).toBeTruthy();
  expect(screen.getByText(t('outcome.UNVERIFIED'), hidden)).toBeTruthy();
});

it('lists an explained word with the others, and leaves out a line that is no ingredient', () => {
  const mentions = [mention('un'), mention('guar gum', 'unknown'), mention('parti no', 'unknown'), mention('xqzt', 'unknown')];
  const kinds: Record<string, 'ingredient' | 'other'> = { 'guar gum': 'ingredient', 'parti no': 'other' };
  const list = ingredientList({ text: 'un, guar gum, parti no, xqzt', mentions, words: [], kindOf: (raw) => kinds[raw] ?? null });
  expect(list.rows.map((row) => row.text)).toEqual(['Un', 'Guar gum']);
  expect(list.unread).toEqual(['xqzt']);
});

it('never quotes a read word that must not stand in an answer', async () => {
  await askWords(['güvenli süt'], teller(meaning('güvenli süt', ['milk'])));
  const mentions = [mention('un'), mention('güvenli süt', 'unknown')];
  expect(milk(mentions)?.line).not.toContain('güvenli');
  expect(viewFromWhy(response(mentions, open('sut_alerjisi')), 'sut_alerjisi', [])).toMatchObject({ placed: [] });
});

it('products on a list leave room for the one that is open', async () => {
  const client = teller();
  for (let index = 0; index < 40; index += 1) await askInBackground([`kelime ${index}`], client);
  expect(client.explainWords).toHaveBeenCalledTimes(24);
  await askWords(['açık ürün'], client);
  expect(client.explainWords).toHaveBeenCalledTimes(25);
});

it('uses no forbidden word', () => {
  for (const key of ['open.absent', 'open.absentLine', 'open.absentLine.colyak', 'open.absentLine.laktoz_intoleransi', 'open.possible', 'open.possibleLine', 'why.placed', 'open.unread'] as const) {
    expect(findForbidden(t(key))).toEqual([]);
  }
});
