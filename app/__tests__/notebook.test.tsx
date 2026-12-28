import { fireEvent, render, screen } from '@testing-library/react-native';
import { ApiError } from '../src/api/errors';
import type { ApiClient } from '../src/api/client';
import conditions from '../src/api/mock/conditions.json';
import type { AnalysisResponse } from '../src/api/types';
import { buildNotebook, citedWords, snippet } from '../src/features/notebook/notebookModel';
import { NotebookScreen } from '../src/features/notebook/NotebookScreen';
import { WordScreen } from '../src/features/notebook/WordScreen';
import { evaluator } from '../src/features/pantry/evaluations';
import { connectPantry, getPantry } from '../src/features/pantry/pantry';
import { createPantry, type NewProduct } from '../src/features/pantry/pantryStore';
import { t } from '../src/i18n';
import { resetSession, startFromTrip, updateSession } from '../src/state/session';
import { clearTrip, rememberOpen } from '../src/state/trip';
import { memoryFiles } from './memoryPantryFiles';

/** A service that finds what the text says; the app must not know any of these words itself. */
const finds = [
  { raw: 'Bugday Unu', kind: 'ingredient', match: { method: 'fuzzy', concept_id: 'en:wheat-flour', matched_alias: 'buğday unu', concept_name_tr: 'wheat flour' } },
  { raw: 'buğday unu', kind: 'ingredient', match: { method: 'exact', concept_id: 'en:wheat-flour', matched_alias: 'buğday unu', concept_name_tr: 'wheat flour' } },
  { raw: 'zurna otu', kind: 'may_contain', match: { method: 'exact', concept_id: 'en:zurna', matched_alias: 'zurna otu' } },
  { raw: 'tuz', kind: 'ingredient', match: { method: 'exact', concept_id: 'en:salt', matched_alias: 'tuz' } },
];
function answer(text: string): AnalysisResponse {
  const mentions = finds.filter(({ raw }) => text.includes(raw)).map((mention, index) => ({ id: `m${index}`, normalized: mention.raw, ...mention }));
  const cited = mentions.filter(({ raw }) => raw !== 'tuz');
  return {
    request_id: 'r', versions: {}, disclaimer: '', mentions,
    results: [{
      condition_id: 'colyak', outcome: cited.length ? 'NOT_SUITABLE' : 'UNVERIFIED', missing_inputs: [], unknown_mentions: [],
      coverage: { active_rules: 1, note_tr: '' },
      reasons: cited.map(({ id, kind }) => ({
        rule_id: 'CEL-01', rule_version: '1', rule_type: kind === 'may_contain' ? 'may_contain' : 'presence',
        outcome: kind === 'may_contain' ? 'CAUTION' : 'NOT_SUITABLE', detail: 'x', mention_ids: [id],
        source: { document: 'eu-1169-2011', section: 'Ek II', url: 'https://eur-lex.europa.eu/x' },
      })),
    }],
  } as unknown as AnalysisResponse;
}
const client: ApiClient = { listConditions: jest.fn(), createAnalysis: jest.fn(async ({ ingredients_text }) => answer(ingredients_text)) };
const product = (name: string, ingredientsText: string): NewProduct => ({
  name, ingredientsText, shelf: 'buy', basis: 'per_100g', nutrition: {}, complete: true,
});

beforeEach(async () => {
  resetSession();
  clearTrip();
  evaluator.forget();
  connectPantry(createPantry(memoryFiles().api));
  updateSession({ selected: ['colyak', 'diyabet'], catalog: conditions.conditions });
  await getPantry().add(product('Gevrek', 'Pirinç, zurna otu içerebilir.'));
  await getPantry().add(product('Bisküvi', 'Bugday Unu, şeker, tuz'));
  await getPantry().add(product('Gofret', 'Şeker, buğday unu, kakao'));
});

describe('the notebook\'s words', () => {
  it('come from what the service cited, joined by concept, most seen first', () => {
    const { products } = getPantry().get();
    const pages = buildNotebook(products, ['colyak', 'diyabet'], ({ ingredientsText }) => citedWords(answer(ingredientsText)));
    expect(pages.map(({ conditionId }) => conditionId)).toEqual(['colyak', 'diyabet']);
    const [flour, zurna] = pages[0].words;
    expect(flour).toMatchObject({ name: 'buğday unu', traceOnly: false });
    expect(flour.products.map(({ name }) => name)).toEqual(['Gofret', 'Bisküvi']);
    expect(flour.spellings).toEqual(['Bugday Unu']);
    expect(zurna).toMatchObject({ name: 'zurna otu', traceOnly: true });
    // Read on the label, but no rule cared about it.
    expect(JSON.stringify(pages)).not.toMatch(/"tuz"/);
    expect(pages[1].words).toEqual([]);
  });

  it('leaves the share out of the name, so one ingredient is one row', () => {
    const { mentions, results } = answer('buğday unu');
    const words = citedWords({ results, mentions: mentions.map((mention) => ({ ...mention, raw: 'buğday unu (%12,5)' })) });
    expect(words[0]).toMatchObject({ name: 'buğday unu', raw: 'buğday unu' });
  });

  it('cuts the label around the word and never in the middle of nothing', () => {
    expect(snippet('Şeker, buğday unu, kakao', 'buğday unu')).toEqual({ before: 'Şeker, ', word: 'buğday unu', after: ', kakao' });
    expect(snippet('Çok uzun bir içindekiler listesi, buğday unu', 'buğday unu')!.before.length).toBeLessThanOrEqual(13);
    expect(snippet('Pirinç', 'buğday unu')).toBeNull();
    // The warning is about the second one; "sütü" is another word.
    expect(snippet('Soya sütü. Süt içerebilir.', 'süt')).toMatchObject({ before: 'Soya sütü. ', word: 'Süt' });
    expect(snippet('Süt, şeker. Süt içerebilir.', 'süt')).toBeNull();
  });
});

describe('Defter', () => {
  const props = () => ({ client, onWord: jest.fn(), onSection: jest.fn(), onScan: jest.fn() });

  it('pastes the words of the stored labels and opens one', async () => {
    const handlers = props();
    await render(<NotebookScreen {...handlers} />);
    expect(await screen.findByRole('button', { name: 'buğday unu. 2 üründe' })).toBeTruthy();
    await fireEvent.press(await screen.findByRole('button', { name: 'zurna otu. İz uyarısı. Gevrek' }));
    expect(handlers.onWord).toHaveBeenCalledWith('colyak', 'en:zurna');
    // No rule about sugar cites a word, so there is no empty page to open.
    expect(screen.queryByRole('button', { name: 'Diyabet' })).toBeNull();
  });

  it('groups by condition under whom it is about, and counts what was looked at today', async () => {
    updateSession({ people: [
      { id: '1', name: 'Elif', color: 0, conditions: ['colyak'] }, { id: '2', name: 'Annem', color: 1, conditions: ['diyabet'] },
    ] as never });
    startFromTrip({ id: 't', at: 0, draft: { ingredientsText: 'Mısır, buğday unu', basis: 'per_100g', nutrition: {} }, label: null, unread: false, textEdited: false, absent: new Set(), stored: null } as never);
    rememberOpen();
    await render(<NotebookScreen {...props()} />);
    expect(await screen.findByRole('button', { name: 'buğday unu. 3 üründe' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Çölyak' })).toBeTruthy();
    expect(screen.getByText('Elif')).toBeTruthy();
    expect(screen.queryByText('Annem')).toBeNull();
  });

  it('says that the words come from examples or trial rules', async () => {
    await render(<NotebookScreen {...props()} client={{ ...client, testRules: true, recordedExample: true }} />);
    await screen.findByRole('button', { name: 'buğday unu. 2 üründe' });
    expect(screen.getByText(/Kurallar ekip onayında.*Örnek sonuç/)).toBeTruthy();
  });

  it('says how it fills while there is nothing in it', async () => {
    connectPantry(createPantry(memoryFiles().api));
    await render(<NotebookScreen {...props()} />);
    expect(await screen.findByText(t('notebook.empty'))).toBeTruthy();
  });

  it.each([
    new ApiError('network', 'x'),
    new ApiError('http', 'x', { status: 503 }),
    new ApiError('http', 'x', { status: 422 }),
  ])('shows a connection message for a filled pantry and retries after %s', async (error) => {
    jest.useFakeTimers();
    try {
      const flaky = { ...client, createAnalysis: jest.fn(client.createAnalysis).mockRejectedValueOnce(error) };
      const view = await render(<NotebookScreen {...props()} client={flaky} />);
      expect(await screen.findByText('Etiketlere bakılamadı. Bağlantını kontrol et.')).toBeTruthy();
      expect(screen.queryByText(t('notebook.empty'))).toBeNull();
      await fireEvent.press(screen.getByRole('button', { name: 'Tekrar dene' }));
      expect(await screen.findByRole('button', { name: 'buğday unu. 2 üründe' })).toBeTruthy();
      await view.unmount();
    } finally {
      evaluator.forget();
      jest.useRealTimers();
    }
  });

  it('shows where a word was seen, how it was read and the source', async () => {
    const onProduct = jest.fn();
    await render(<WordScreen conditionId="colyak" word="en:wheat-flour" client={client} onBack={jest.fn()} onProduct={onProduct} />);
    expect(await screen.findByRole('header', { name: 'buğday unu' })).toBeTruthy();
    expect(screen.getByText(/Bugday Unu/)).toBeTruthy();
    expect(screen.getByRole('link', { name: t('source.eu-1169-2011') })).toBeTruthy();
    expect(screen.queryByText(/wheat flour/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Gofret' }));
    expect(onProduct).toHaveBeenCalledWith(getPantry().get().products[0].id);
  });
});
