import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import type { AnalysisResponse } from '../src/api/types';
import { ApiError } from '../src/api/errors';
import { createMockClient } from '../src/api/mock';
import conditionsFixture from '../src/api/mock/conditions.json';
import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import { WhyScreen } from '../src/features/why/WhyScreen';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import { t } from '../src/i18n';
import { findForbidden } from '../src/i18n/forbidden';
import { connectScan, createMemoryScan } from '../src/features/results/photo';
import type { ScannedLabel } from '../src/features/scan/types';
import { getSession, resetSession, updateSession } from '../src/state/session';
import serviceResponses from './reviewedServiceResponses.json';
import { clearTrip } from '../src/state/trip';

const allIds = reviewedFixture.results.map((r) => r.condition_id);
const names = Object.fromEntries(conditionsFixture.conditions.map((c) => [c.condition_id, c.name_tr]));

const plain: Record<string, string> = {
  colyak: 'Etikette “buğday unu” yazıyor.',
  diyabet: `Şekerler 48 g / 100 g (5 g sınırının üstünde). ${t('results.limitNote')}`,
  laktoz_intoleransi: `Süt görünmüyor. Bu, laktoz olmadığını kanıtlamaz. ${t('results.noIssueScope')}`,
};
/** Conditions without a finding share one line; this opens it. */
async function openRest() {
  await fireEvent.press(within(await screen.findByTestId('open-results')).getAllByRole('button')[0]);
}
const reviewedCardLabel = (id: string, badge: string) => `${names[id]}, ${badge}. ${plain[id]}`;

beforeEach(() => {
  resetSession();
  clearTrip();
  updateSession({
    selected: allIds,
    catalog: conditionsFixture.conditions,
    draft: { ingredientsText: 'İçindekiler: buğday unu, şeker.', basis: 'per_100g', nutrition: { sugars_g: '48' } },
  });
});

type JsonNode = { children?: (JsonNode | string)[] | null } | string | null;

function renderedStrings(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(renderedStrings);
  if (node && typeof node === 'object') return renderedStrings((node as Exclude<JsonNode, string | null>).children ?? []);
  return [];
}

function failingOnce(error: ApiError): ApiClient & { calls: number } {
  const ok = createMockClient({ delayMs: 0, mode: 'reviewed' });
  const client = {
    calls: 0,
    listConditions: ok.listConditions,
    createAnalysis(body: Parameters<ApiClient['createAnalysis']>[0]) {
      client.calls += 1;
      return client.calls === 1 ? Promise.reject(error) : ok.createAnalysis(body);
    },
  };
  return client;
}

describe('ResultsScreen (07 §3 Sonuç, §4)', () => {
  it('loading, then the findings by severity, and the open conditions behind one line', async () => {
    await render(<ResultsScreen client={createMockClient({ delayMs: 100, mode: 'reviewed' })} onNavigate={jest.fn()} />);
    expect(screen.getByLabelText(t('results.loading'))).toBeTruthy();
    const cards = await screen.findAllByTestId('result-card');
    for (const label of ['Uygun değil', 'Dikkat', 'Engel bulunmadı']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    const order = cards.map((card) => card.props.accessibilityLabel as string);
    expect(order[0]).toBe(reviewedCardLabel('colyak', 'Uygun değil'));
    expect(order[1]).toBe(reviewedCardLabel('diyabet', 'Dikkat'));
    expect(order.at(-1)).toBe(reviewedCardLabel('laktoz_intoleransi', 'Engel bulunmadı'));
    const open = reviewedFixture.results.filter(({ outcome }) => outcome === 'UNVERIFIED');
    expect(cards).toHaveLength(allIds.length - open.length);
    expect(screen.getByRole('button', { name: new RegExp(`^${t('results.open', { count: open.length })}\\..*Doğrulanamadı\\.$`) })).toBeTruthy();
    await openRest();
    expect(screen.getAllByTestId('result-card')).toHaveLength(allIds.length);
    expect(screen.getAllByText('Doğrulanamadı').length).toBe(open.length);
  });

  it('never puts "Engel bulunmadı" above a condition that is still open', async () => {
    const mixed = reviewedFixture.results.filter(({ outcome }) => outcome === 'UNVERIFIED' || outcome === 'NO_ISSUE_FOUND');
    updateSession({ selected: mixed.map(({ condition_id }) => condition_id) });
    const client = { listConditions: jest.fn(), createAnalysis: jest.fn(async () => ({ ...reviewedFixture, results: mixed }) as AnalysisResponse) };
    await render(<ResultsScreen client={client as unknown as ApiClient} onNavigate={jest.fn()} />);
    const cards = await screen.findAllByTestId('result-card');
    expect(cards[0].props.accessibilityLabel).toMatch(/, Doğrulanamadı\./);
    expect(cards.at(-1)!.props.accessibilityLabel).toMatch(/, Engel bulunmadı\./);
  });

  it('each result keeps its coverage in Why, including "Engel bulunmadı", outside the result card', async () => {
    const client = createMockClient({ delayMs: 0, mode: 'reviewed' });
    const results = await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
    await openRest();
    const cards = await screen.findAllByTestId('result-card');
    for (const result of reviewedFixture.results) {
      const card = cards.find((entry) => entry.props.accessibilityLabel.startsWith(`${names[result.condition_id]},`))!;
      expect(within(card).queryByText(result.coverage.note_tr)).toBeNull();
    }
    await results.unmount();
    for (const result of reviewedFixture.results) {
      const detail = await render(<WhyScreen conditionId={result.condition_id} onBack={jest.fn()} client={client} />);
      expect(screen.getByText(result.coverage.note_tr)).toBeTruthy();
      await detail.unmount();
    }
  });

  it('announces the visible result reason and scope on the card button', async () => {
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onNavigate={jest.fn()} />);
    const cards = await screen.findAllByTestId('result-card');
    const card = cards.find((entry) => entry.props.accessibilityLabel.startsWith(`${names.laktoz_intoleransi},`))!;
    const reason = 'Süt görünmüyor. Bu, laktoz olmadığını kanıtlamaz.';
    expect(within(card).getByText(reason, { exact: false })).toBeTruthy();
    const scope = within(card).getByText(t('results.noIssueScope')).props.children;

    expect(screen.getByRole('button', { name: `${names.laktoz_intoleransi}, Engel bulunmadı. ${reason} ${scope}` })).toBe(card);
  });

  it('shows the label text and one combined card with access to each reason', async () => {
    const onNavigate = jest.fn();
    const label = 'Buğday unu, şeker, glikoz şurubu, bitkisel yağ, kakao, süt tozu ve baharat.';
    updateSession({ draft: { ...getSession().draft, ingredientsText: label } });
    await render(<ResultsScreen client={createMockClient({ delayMs: 0 })} onNavigate={onNavigate} />);
    const group = await screen.findByTestId('combined-result-card');
    expect(screen.queryAllByTestId('result-card')).toHaveLength(0);
    expect(within(group).getByText(t('results.combinedNoRules', { count: allIds.length }))).toBeTruthy();
    expect(within(group).getByText('Doğrulanamadı')).toBeTruthy();
    expect(screen.queryByText(label)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t('ingredients.raw') }));
    expect(screen.getByText(label)).toBeTruthy();
    const reasons = screen.getByTestId('combined-reasons');
    await fireEvent.press(within(reasons).getByRole('button', { name: t('results.why') }));
    expect(within(reasons).getAllByRole('button')).toHaveLength(allIds.length + 1);
    await fireEvent.press(within(reasons).getByRole('button', { name: t('results.whyLabel', { name: names.colyak }) }));
    expect(onNavigate).toHaveBeenCalledWith({ screen: 'why', conditionId: 'colyak' });
  });

  it('sends exactly the draft and the selected ids', async () => {
    const base = createMockClient({ delayMs: 0, mode: 'reviewed' });
    const client: ApiClient = { listConditions: base.listConditions, createAnalysis: jest.fn(base.createAnalysis) };
    await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(client.createAnalysis).toHaveBeenCalledTimes(1);
    expect(client.createAnalysis).toHaveBeenCalledWith({
      ingredients_text: 'İçindekiler: buğday unu, şeker.',
      nutrition: { basis: 'per_100g', sugars_g: 48 },
      conditions: allIds,
    });
  });

  it('missing sodium gets a salt message and a button that opens the salt entry', async () => {
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onNavigate={onNavigate} />);
    await openRest();
    expect(await screen.findByText(/Sonuç için tuz \(ya da sodyum\) değeri gerekiyor\./)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Tuz değerini ekle' }));
    expect(onNavigate).toHaveBeenCalledWith({ screen: 'value', field: 'salt_g' });
  });

  it('shows the phosphate caution and still offers to fill in the missing sodium', async () => {
    const onNavigate = jest.fn();
    const client: ApiClient = {
      listConditions: jest.fn(),
      createAnalysis: jest.fn().mockResolvedValue(serviceResponses.missingSodiumWithCaution),
    };
    await render(<ResultsScreen client={client} onNavigate={onNavigate} />);
    const card = await screen.findByTestId('result-card');
    expect(within(card).getByText('Dikkat')).toBeTruthy();
    expect(within(card).getByText(/E450/u)).toBeTruthy();
    expect(screen.getByText('Ayrıca tuz (ya da sodyum) değeri girilmediği için bu durumun bir kısmı değerlendirilemedi.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Tuz değerini ekle' }));
    expect(onNavigate).toHaveBeenCalledWith({ screen: 'value', field: 'salt_g' });
  });

  it('hides the template explanation and keeps the fixed disclaimer', async () => {
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.queryByText(reviewedFixture.explanation.text_tr)).toBeNull();
    expect(screen.queryByText(t('results.explanationTitle'))).toBeNull();
    expect(screen.getByText(reviewedFixture.disclaimer)).toBeTruthy();
  });

  it('keeps the LLM explanation one tap away and the fixed disclaimer in sight', async () => {
    const text = 'Sonuçların ayrıntıları kartlarda yer alıyor.';
    const response: AnalysisResponse = {
      ...(reviewedFixture as AnalysisResponse),
      explanation: { generator: 'llm', text_tr: text },
    };
    const client: ApiClient = { listConditions: jest.fn(), createAnalysis: jest.fn().mockResolvedValue(response) };
    await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
    await fireEvent.press(await screen.findByRole('button', { name: t('results.details') }));
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText(t('results.explanationTitle'))).toBeTruthy();
    expect(screen.getByText(reviewedFixture.disclaimer)).toBeTruthy();
    expect(screen.getAllByText(/^(Uygun değil|Açıklama)$/u).map((node) => node.props.children)).toEqual([
      'Uygun değil', 'Açıklama',
    ]);
  });

  it('hides the explanation block when the response has none (07 §3)', async () => {
    updateSession({ selected: ['colyak'] });
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.queryByText(t('results.explanationTitle'))).toBeNull();
    expect(screen.getByText(reviewedFixture.disclaimer)).toBeTruthy();
  });

  it('renders no forbidden word', async () => {
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    const texts = renderedStrings(screen.toJSON()).filter((s) => s !== reviewedFixture.disclaimer);
    expect(texts.length).toBeGreaterThan(20);
    expect(texts.flatMap(findForbidden)).toEqual([]);
  });

  it('empty results are the "no result" state, not a blank screen', async () => {
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'empty' })} onNavigate={jest.fn()} />);
    expect(await screen.findByText(t('results.empty'))).toBeTruthy();
    expect(screen.queryAllByTestId('result-card')).toHaveLength(0);
  });

  it('network error: message, announcement, retry recovers; "back to review" navigates', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    const client = failingOnce(new ApiError('network', 'x'));
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={client} onNavigate={onNavigate} />);
    expect(await screen.findByText(t('errors.network'))).toBeTruthy();
    expect(announce).toHaveBeenCalledWith(`${t('errors.offlineTitle')}. ${t('errors.network')}`);
    await fireEvent.press(screen.getByRole('button', { name: t('results.checkText') }));
    expect(onNavigate).toHaveBeenCalledWith({ screen: 'text' });
    await fireEvent.press(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findAllByTestId('result-card')).not.toHaveLength(0);
    expect(client.calls).toBe(2);
    announce.mockRestore();
  });

  it('413 sends the user back to the review; 422 back to the profile', async () => {
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={failingOnce(new ApiError('http', 'x', { status: 413 }))} onNavigate={onNavigate} />);
    expect(await screen.findByText(t('errors.tooLong'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('common.retry') })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t('results.checkText') }));
    expect(onNavigate).toHaveBeenLastCalledWith({ screen: 'text' });

    await render(<ResultsScreen client={failingOnce(new ApiError('http', 'x', { status: 422 }))} onNavigate={onNavigate} />);
    expect(await screen.findByText(t('errors.invalidRequest'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('results.backToProfile') }));
    expect(onNavigate).toHaveBeenLastCalledWith({ screen: 'profile' });
  });

  it('"new label" clears the draft and goes to an empty review', async () => {
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onNavigate={onNavigate} />);
    await screen.findAllByTestId('result-card');
    await fireEvent.press(screen.getByRole('button', { name: t('results.newLabel') }));
    expect(onNavigate).toHaveBeenCalledWith({ screen: 'new' });
  });

  it('review finding: a mock (recorded) answer is labelled as an example, a real client answer is not', async () => {
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.getByText(t('results.recordedExample'))).toBeTruthy();

    const mock = createMockClient({ delayMs: 0, mode: 'reviewed' });
    const real: ApiClient = { listConditions: mock.listConditions, createAnalysis: mock.createAnalysis };
    await render(<ResultsScreen client={real} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.queryByText(t('results.recordedExample'))).toBeNull();
  });
});

describe('ResultsScreen → "Neden?" and the real service (#35)', () => {
  it('every card opens its "Neden?" screen, by tapping the card or its "Neden?" button', async () => {
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onNavigate={onNavigate} />);
    const cards = await screen.findAllByTestId('result-card');
    expect(screen.getAllByRole('button', { name: reviewedCardLabel('colyak', 'Uygun değil') })).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: reviewedCardLabel('diyabet', 'Dikkat') }));
    expect(onNavigate).toHaveBeenLastCalledWith({ screen: 'why', conditionId: 'diyabet' });
    await fireEvent.press(cards[0]);
    expect(onNavigate).toHaveBeenLastCalledWith({ screen: 'why', conditionId: 'colyak' });
  });

  it('a successful answer stays in memory for "Neden?"; an error leaves none behind', async () => {
    await render(<ResultsScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(getSession().analysis?.results.map((r) => r.condition_id)).toEqual(allIds);

    await render(<ResultsScreen client={failingOnce(new ApiError('network', 'x'))} onNavigate={jest.fn()} />);
    expect(await screen.findByText(t('errors.network'))).toBeTruthy();
    expect(getSession().analysis).toBeNull();
  });

  it('"Metni düzelt" opens the review on the ingredients text', async () => {
    const response = JSON.parse(JSON.stringify(reviewedFixture));
    for (const r of response.results) {
      r.outcome = 'UNVERIFIED';
      r.outcome_label_tr = 'Doğrulanamadı';
    }
    response.results[0].unknown_mentions = ['m1'];
    const client: ApiClient = { listConditions: jest.fn(), createAnalysis: jest.fn().mockResolvedValue(response) };
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={client} onNavigate={onNavigate} />);
    await fireEvent.press(await screen.findByRole('button', { name: t('results.fixText') }));
    expect(onNavigate).toHaveBeenCalledWith({ screen: 'text' });
  });

  it('a malformed answer is an error with its own message, never a result', async () => {
    const client = failingOnce(new ApiError('invalid_response', 'x'));
    await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
    expect(await screen.findByText(t('errors.invalidResponse'))).toBeTruthy();
    expect(screen.queryAllByTestId('result-card')).toHaveLength(0);
  });

  it.each([
    [new ApiError('timeout', 'x'), 'errors.network'],
    [new ApiError('http', 'x', { status: 500 }), 'errors.server'],
    [new ApiError('http', 'x', { status: 503 }), 'errors.server'],
    [new ApiError('http', 'x', { status: 400 }), 'errors.generic'],
  ] as const)('%p → %s with retry, no card', async (error, key) => {
    await render(<ResultsScreen client={failingOnce(error)} onNavigate={jest.fn()} />);
    expect(await screen.findByText(t(key))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('common.retry') })).toBeTruthy();
    expect(screen.queryAllByTestId('result-card')).toHaveLength(0);
  });

  it('429 with Retry-After: retry is disabled and counts down, then works', async () => {
    jest.useFakeTimers();
    try {
      const client = failingOnce(new ApiError('http', 'x', { status: 429, retryAfterSeconds: 2 }));
      await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
      await act(async () => { await jest.advanceTimersByTimeAsync(0); });
      expect(screen.getByText(t('errors.rateLimited'))).toBeTruthy();
      const waiting = screen.getByRole('button', { name: t('results.retryIn', { seconds: 2 }) });
      expect(waiting.props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.press(waiting);
      expect(client.calls).toBe(1);
      await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
      expect(screen.getByRole('button', { name: t('results.retryIn', { seconds: 1 }) })).toBeTruthy();
      await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
      const ready = screen.getByRole('button', { name: t('common.retry') });
      expect(ready.props.accessibilityState?.disabled ?? false).toBe(false);
      await fireEvent.press(ready);
      await act(async () => { await jest.advanceTimersByTimeAsync(10); });
      expect(client.calls).toBe(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('a client on the test rule table is labelled; a product client is not', async () => {
    const mock = createMockClient({ delayMs: 0, mode: 'reviewed' });
    const testRules: ApiClient = { testRules: true, listConditions: mock.listConditions, createAnalysis: mock.createAnalysis };
    await render(<ResultsScreen client={testRules} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.getByText(t('results.testRules'))).toBeTruthy();

    const product: ApiClient = { listConditions: mock.listConditions, createAnalysis: mock.createAnalysis };
    await render(<ResultsScreen client={product} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.queryByText(t('results.testRules'))).toBeNull();
  });
});

describe('ResultsScreen with a photo', () => {
  const line = { x: 0.2, y: 0.3, width: 0.3, height: 0.02 };
  const next = { x: 0.1, y: 0.33, width: 0.2, height: 0.02 };
  const label: ScannedLabel = {
    photo: { uri: 'file:///pack.jpg', width: 1000, height: 2000 },
    lines: [{ text: 'Buğday', confidence: 1, box: line }, { text: 'unu, şeker', confidence: 1, box: next }],
    ingredientsText: 'Buğday\nunu, şeker', nutrition: { sugars_g: '48', salt_g: '0,3' }, basis: 'per_100g', complete: true,
  };

  function scan(overrides: Partial<ScannedLabel> = {}) {
    const source = createMemoryScan((_, text) => (text === 'buğday unu' ? [line, next] : []));
    connectScan(source);
    const scanned = { ...label, ...overrides };
    source.setScan({ kind: 'label', label: scanned });
    return { source, scanned };
  }
  afterEach(() => connectScan(createMemoryScan()));

  const reviewed = () => createMockClient({ delayMs: 0, mode: 'reviewed' });

  it('starts from the scan and marks every box of a phrase split over two lines', async () => {
    const { scanned } = scan();
    await render(<ResultsScreen client={reviewed()} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(getSession().draft.ingredientsText).toBe(scanned.ingredientsText);
    expect(screen.getAllByTestId('mark-NOT_SUITABLE')).toHaveLength(2);
    expect(screen.getAllByText('gluten')).toHaveLength(1);
    expect(screen.getByLabelText(t('results.photoMarked', { words: 'buğday unu' }))).toBeTruthy();
  });

  it('uses the numbers read from the photo at once, and asks no question', async () => {
    scan();
    const client = reviewed();
    const ask = jest.spyOn(client, 'createAnalysis');
    await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0].nutrition).toMatchObject({ basis: 'per_100g', salt_g: 0.3 });
    expect(screen.queryByText(/doğru mu\?/)).toBeNull();
  });

  it('a given number stays editable after the result', async () => {
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={reviewed()} onNavigate={onNavigate} />);
    await fireEvent.press(await screen.findByRole('button', { name: t('results.details') }));
    await fireEvent.press(screen.getByRole('button', { name: 'Şeker 48 g, düzelt' }));
    expect(onNavigate).toHaveBeenCalledWith({ screen: 'value', field: 'sugars_g' });
  });

  it('unread lines: no "Engel bulunmadı" anywhere, and both ways out', async () => {
    scan({ complete: false });
    const onNavigate = jest.fn();
    await render(<ResultsScreen client={reviewed()} onNavigate={onNavigate} />);
    await screen.findAllByTestId('result-card');
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/Engel bulunmadı/);
    // The refusal stands without them, so they wait under the details.
    expect(screen.queryByText(t('unread.title'))).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t('results.details') }));
    expect(screen.getByText(t('unread.title'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('unread.retake') }));
    expect(onNavigate).toHaveBeenLastCalledWith({ screen: 'retake' });
    await fireEvent.press(screen.getByRole('button', { name: t('results.fixText') }));
    expect(onNavigate).toHaveBeenLastCalledWith({ screen: 'text' });
  });

  it('a network error keeps the photo, text, numbers and person, and retry sends the same request', async () => {
    const { source, scanned } = scan();
    const client = failingOnce(new ApiError('network', 'x'));
    const ask = jest.spyOn(client, 'createAnalysis');
    updateSession({ personName: 'Elif' });
    await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
    expect(await screen.findByText(t('errors.keptPhoto'))).toBeTruthy();
    const before = getSession();
    await fireEvent.press(screen.getByRole('button', { name: t('common.retry') }));
    await screen.findAllByTestId('result-card');
    expect(ask.mock.calls[1][0]).toEqual(ask.mock.calls[0][0]);
    expect(getSession()).toMatchObject({ draft: before.draft, label: scanned, personName: 'Elif', selected: before.selected });
    expect(source.getScan()).toEqual({ kind: 'label', label: scanned });
  });

  it('keeps the test-rule notice on every result', async () => {
    scan();
    await render(<ResultsScreen client={{ ...reviewed(), testRules: true }} onNavigate={jest.fn()} />);
    await screen.findAllByTestId('result-card');
    expect(screen.getByText(/Kurallar ekip onayında/)).toBeTruthy();
  });
});
