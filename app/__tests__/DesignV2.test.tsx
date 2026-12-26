import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import productFixture from '../src/api/mock/analysis.json';
import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import conditions from '../src/api/mock/conditions.json';
import type { AnalysisResponse } from '../src/api/types';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import { TextScreen } from '../src/features/review/TextScreen';
import { WhyScreen } from '../src/features/why/WhyScreen';
import { t } from '../src/i18n';
import { emptyDraft, resetSession, updateSession } from '../src/state/session';
import { colors } from '../src/theme';

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const badgeTokens = Object.entries(colors).flatMap(([theme, palette]) =>
  Object.entries(palette.outcome).map(([outcome, pair]) => ({ theme, outcome, ...pair })),
);

it.each(badgeTokens)('$theme $outcome badge meets 4.5:1 against its own surface', ({ text, background }) => {
  const pair = [luminance(text), luminance(background)].sort((a, b) => b - a);
  expect((pair[0] + 0.05) / (pair[1] + 0.05)).toBeGreaterThanOrEqual(4.5);
});

const leakage = /AGENTS\.md|\bFR-|\beu-|kapsam dışı\)|→ kullanıcıdan istenir|kural yok\)/iu;

function assertNoLeaks() {
  expect(JSON.stringify(screen.toJSON())).not.toMatch(leakage);
}

it.each(Object.entries(colors))('%s text colours meet 4.5:1 on every surface they are used on', (_, palette) => {
  const pairs = [
    [palette.text, palette.paper], [palette.text, palette.soft], [palette.muted, palette.paper], [palette.muted, palette.soft],
    [palette.accent, palette.paper], [palette.accent, palette.soft], [palette.onAccent, palette.accent],
    [palette.danger, palette.paper], [palette.danger, palette.soft],
  ];
  for (const pair of pairs) {
    const [light, dark] = pair.map(luminance).sort((a, b) => b - a);
    expect((light + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});

it('renders only structured presentation text from product and reviewed answers through Results, Why and Review', async () => {
  resetSession();
  const product = JSON.parse(JSON.stringify(productFixture)) as AnalysisResponse;
  const reviewed = JSON.parse(JSON.stringify(reviewedFixture)) as AnalysisResponse;
  const engine = product.results[0];
  engine.reasons[0].source.document = 'AGENTS.md kırmızı çizgi 3';
  const unknown = { id: 'm20', raw: 'FR-13', normalized: 'fr-13', kind: 'ingredient', match: { method: 'unknown' } } as const;
  const help = { ...unknown, id: 'm21', raw: 'çözümlenemeyen', normalized: 'çözümlenemeyen' };
  const celiac = reviewed.results[0];
  celiac.reasons.push(engine.reasons[0]);
  celiac.unknown_mentions = [unknown.id, help.id];
  reviewed.mentions.push(unknown, help);
  celiac.evidence = [{ source: 'CTD', relation: 'AGENTS.md · FR-13 · eu-1169-2011' }];
  reviewed.explanation = { generator: 'template', text_tr: 'AGENTS.md · FR-13 · eu-1169-2011' };
  updateSession({
    selected: reviewed.results.map(({ condition_id }) => condition_id),
    catalog: conditions.conditions,
    draft: { ...emptyDraft, ingredientsText: 'Buğday unu, şeker.' },
  });

  const client: ApiClient = { listConditions: jest.fn(), createAnalysis: jest.fn().mockResolvedValue(reviewed) };
  const results = await render(<ResultsScreen client={client} onNavigate={jest.fn()} />);
  await screen.findAllByTestId('result-card');
  expect(screen.queryByText(t('results.explanationTitle'))).toBeNull();
  assertNoLeaks();
  await results.unmount();

  const why = await render(<WhyScreen conditionId="colyak" client={client} onBack={jest.fn()} />);
  expect(screen.getByText(t('source.eu-1169-2011'))).toBeTruthy();
  expect(screen.getByText(t('why.engineSource'))).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: t('why.research') }));
  expect(screen.getByText('CTD')).toBeTruthy();
  assertNoLeaks();
  await why.unmount();

  const review = await render(<TextScreen onBack={jest.fn()} onSubmit={jest.fn()} />);
  expect(screen.getByRole('button', { name: t('text.unknownEdit', { mention: help.raw }) })).toBeTruthy();
  assertNoLeaks();
  await review.unmount();

  updateSession({ analysis: product });
  await render(<WhyScreen conditionId="diyabet" client={client} onBack={jest.fn()} />);
  expect(screen.getByText(t('why.engineSource'))).toBeTruthy();
  assertNoLeaks();
});
