import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import conditionsFixture from '../src/api/mock/conditions.json';
import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import type { AnalysisResponse } from '../src/api/types';
import { WhyScreen } from '../src/features/why/WhyScreen';
import { t } from '../src/i18n';
import { findForbidden } from '../src/i18n/forbidden';
import { resetSession, updateSession } from '../src/state/session';

type JsonNode = { children?: (JsonNode | string)[] | null } | string | null;

function renderedStrings(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(renderedStrings);
  if (node && typeof node === 'object') return renderedStrings((node as Exclude<JsonNode, string | null>).children ?? []);
  return [];
}

function enriched(): AnalysisResponse {
  const response = JSON.parse(JSON.stringify(reviewedFixture)) as AnalysisResponse;
  response.mentions.push({
    id: 'm9', raw: 'xyzabc', normalized: 'xyzabc', kind: 'ingredient', parent_id: null,
    match: { method: 'unknown' },
  });
  response.mentions.find((m) => m.id === 'm1')!.allergen_group = 'gluten içeren tahıllar';
  const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
  celiac.unknown_mentions = ['m9'];
  celiac.evidence = [{ concept_id: 'en:wheat-flour', source: 'CTD', relation: 'ilişki kaydı', source_version: '2026-10' }];
  return response;
}

beforeEach(() => {
  resetSession();
  updateSession({ catalog: conditionsFixture.conditions, analysis: enriched() });
});

describe('WhyScreen (07 §3 Neden?)', () => {
  it('content: header with badge, then every non-empty section', async () => {
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
    expect(screen.getByLabelText('Çölyak, Uygun değil')).toBeTruthy();
    for (const heading of ['why.reasons', 'why.sources', 'why.matched', 'why.unknown', 'why.coverage', 'why.research'] as const) {
      expect(screen.getByRole('header', { name: t(heading) })).toBeTruthy();
    }
    expect(screen.getByText(/bulunan: buğday unu/)).toBeTruthy();
    expect(screen.getByText('eu-1169-2011 · Ek II md. 1')).toBeTruthy();
    expect(screen.getByText('buğday unu')).toBeTruthy();
    expect(screen.getByText(t('why.allergenGroup', { group: 'gluten içeren tahıllar' }))).toBeTruthy();
    expect(screen.getByText('xyzabc')).toBeTruthy();
    expect(screen.getByText(reviewedFixture.results[0].coverage.note_tr)).toBeTruthy();
  });

  it('research information is under its own heading with "Bu bilgi sonucu etkilemez" (FR-8, K5)', async () => {
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
    expect(screen.getByText(t('why.researchNote'))).toBeTruthy();
    expect(screen.getByText(/CTD/)).toBeTruthy();
  });

  it('empty sections are hidden (amount rule: no chips, no unknown, no research)', async () => {
    await render(<WhyScreen conditionId="diyabet" onBack={jest.fn()} />);
    expect(screen.getByRole('header', { name: t('why.reasons') })).toBeTruthy();
    expect(screen.getByRole('header', { name: t('why.coverage') })).toBeTruthy();
    for (const heading of ['why.matched', 'why.unknown', 'why.research'] as const) {
      expect(screen.queryByRole('header', { name: t(heading) })).toBeNull();
    }
    expect(screen.queryByText(t('why.researchNote'))).toBeNull();
  });

  it('no reasons: only the coverage section, no "no reason" placeholder', async () => {
    const response = enriched();
    response.results.find((r) => r.condition_id === 'diyabet')!.reasons = [];
    updateSession({ analysis: response });
    await render(<WhyScreen conditionId="diyabet" onBack={jest.fn()} />);
    expect(screen.queryByRole('header', { name: t('why.reasons') })).toBeNull();
    expect(screen.queryByRole('header', { name: t('why.sources') })).toBeNull();
    expect(screen.getByRole('header', { name: t('why.coverage') })).toBeTruthy();
  });

  it('missing inputs are listed under coverage', async () => {
    await render(<WhyScreen conditionId="hipertansiyon" onBack={jest.fn()} />);
    expect(screen.getByText(t('why.missingInputs', { fields: t('nutrition.sodium_g') }))).toBeTruthy();
  });

  it('missing: nothing in memory → message and a way back, no invented result', async () => {
    updateSession({ analysis: null });
    const onBack = jest.fn();
    await render(<WhyScreen conditionId="colyak" onBack={onBack} />);
    expect(screen.getByText(t('why.missing'))).toBeTruthy();
    for (const label of ['Uygun değil', 'Dikkat', 'Engel bulunmadı', 'Doğrulanamadı']) {
      expect(screen.queryByText(label)).toBeNull();
    }
    await fireEvent.press(screen.getByRole('button', { name: t('why.back') }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('renders no forbidden word and keeps the disclaimer', async () => {
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
    expect(screen.getByText(t('disclaimer'))).toBeTruthy();
    const texts = renderedStrings(screen.toJSON()).filter((s) => s !== t('disclaimer'));
    expect(texts.flatMap(findForbidden)).toEqual([]);
  });

  it('the test rule table banner is shown here too, so this screen alone never looks like a product result', async () => {
    const testRules = { testRules: true, listConditions: jest.fn(), createAnalysis: jest.fn() } as ApiClient;
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} client={testRules} />);
    expect(screen.getByText(t('results.testRules'))).toBeTruthy();
    const product = { listConditions: jest.fn(), createAnalysis: jest.fn() } as ApiClient;
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} client={product} />);
    expect(screen.queryByText(t('results.testRules'))).toBeNull();
  });

  it('a reason without a rule id shows only its label', async () => {
    await render(<WhyScreen conditionId="kronik_bobrek" onBack={jest.fn()} />);
    expect(screen.queryByText(/· -$/)).toBeNull();
    expect(screen.getAllByText('Doğrulanamadı').length).toBeGreaterThan(1);
  });
});
