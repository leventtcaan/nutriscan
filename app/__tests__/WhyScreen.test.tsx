import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import type { ApiClient } from '../src/api/client';
import conditionsFixture from '../src/api/mock/conditions.json';
import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import type { AnalysisResponse } from '../src/api/types';
import { WhyScreen } from '../src/features/why/WhyScreen';
import { t } from '../src/i18n';
import { findForbidden } from '../src/i18n/forbidden';
import { getSession, resetSession, updateSession } from '../src/state/session';
import serviceResponses from './reviewedServiceResponses.json';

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
  const analysis = enriched();
  updateSession({ catalog: conditionsFixture.conditions, analysis, draft: { ...getSession().draft, ingredientsText: analysis.mentions.map(({ raw }) => raw).join(', ') } });
});

const openRules = () => fireEvent.press(screen.getByRole('button', { name: t('why.rules') }));

describe('WhyScreen (07 §3 Neden?)', () => {
  it('content: outcome first, then the reason, the matched words, sources and what cannot be seen', async () => {
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
    expect(screen.getByLabelText('Çölyak, Uygun değil')).toBeTruthy();
    expect(screen.getAllByText('Etikette “buğday unu” yazıyor.')).toHaveLength(1);
    expect(screen.queryByText(/bulunan:|varsayılan|beyan:/)).toBeNull();
    expect(screen.getByText('buğday unu')).toBeTruthy();
    expect(screen.getByText('gluten içeren tahıllar')).toBeTruthy();
    // What could not be recognised is counted, not poured out between the ingredients.
    expect(screen.queryByText('xyzabc')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t('ingredients.unread', { count: 1 }) }));
    expect(screen.getByText('xyzabc')).toBeTruthy();
    expect(screen.getByText(t('source.eu-1169-2011'))).toBeTruthy();
    expect(screen.getByText('Ek II md. 1')).toBeTruthy();
    expect(screen.queryByText(/eu-1169-2011/)).toBeNull();
    expect(screen.getByRole('header', { name: t('why.coverage') })).toBeTruthy();
    expect(screen.getByText(reviewedFixture.results[0].coverage.note_tr)).toBeTruthy();
  });

  it('keeps rule ids out of sight until "Kural özeti" is opened', async () => {
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
    expect(screen.queryByText(/CEL-01/)).toBeNull();
    await openRules();
    expect(screen.getByText('Kural CEL-01 · Sürüm 1 · iki bağımsız inceleme')).toBeTruthy();
    expect(screen.getByText('Gluten ya da gluten içeren tahıldan yapılmış içerik var.')).toBeTruthy();
  });

  it('claims no independent review for the test rule table', async () => {
    const client = { testRules: true, listConditions: jest.fn(), createAnalysis: jest.fn() } as ApiClient;
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} client={client} />);
    await openRules();
    expect(screen.getByText('Kural CEL-01 · Sürüm 1')).toBeTruthy();
    expect(screen.queryByText(/bağımsız inceleme/)).toBeNull();
  });

  it('says next to an amount that the limit is a legal one, not a personal one', async () => {
    await render(<WhyScreen conditionId="diyabet" onBack={jest.fn()} />);
    expect(screen.getByText(t('results.limitNote'))).toBeTruthy();
  });

  it('says what is missing large, and explains a bare "Doğrulanamadı" only where nothing else is said', async () => {
    const first = await render(<WhyScreen conditionId="hipertansiyon" onBack={jest.fn()} />);
    expect(screen.getByText('Tuz değeri eksik')).toBeTruthy();
    expect(screen.getByText('Doğrulanamadı')).toBeTruthy();
    expect(screen.queryByText(t('why.unverified'))).toBeNull();
    await first.unmount();
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
    expect(screen.queryByText(t('why.unverified'))).toBeNull();
  });

  it('switches between the results', async () => {
    const onSelect = jest.fn();
    updateSession({ selected: ['colyak', 'diyabet'] });
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} onSelect={onSelect} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Diyabet, Dikkat' }));
    expect(onSelect).toHaveBeenCalledWith('diyabet');
  });

  it('keeps a summary that differs from the reasons', async () => {
    const response = enriched();
    const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
    celiac.reasons = [{ ...celiac.reasons[0], outcome: 'CAUTION', detail: 'Etikette uyarı var.' }];
    updateSession({ analysis: response });
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
    await openRules();
    expect(screen.getByText(t('outcomeLine.fallback.NOT_SUITABLE'))).toBeTruthy();
    expect(screen.getByText('Etikette uyarı var.')).toBeTruthy();
  });

  it('explains an ambiguous may-contain mention without claiming the rule is missing', async () => {
    updateSession({ analysis: serviceResponses.ambiguousMayContain as AnalysisResponse });
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);

    expect(screen.getByText('Etiketteki 1 ifade tanınmadı; bu yüzden kesin sonuç verilemedi.')).toBeTruthy();
    expect(screen.getByText('karoten')).toBeTruthy();
    expect(screen.queryByText(/ayrı bir kural tanımlı değil/)).toBeNull();
  });

  it('labels an overridden claim with its own outcome under other checks', async () => {
    updateSession({ analysis: serviceResponses.ambiguousMayContain as AnalysisResponse });
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);

    expect(screen.getByLabelText(/^Çölyak, .*Doğrulanamadı$/)).toBeTruthy();
    const claim = /^Gluten kaynağı yok ve etikette 'glutensiz' beyanı var/u;
    expect(screen.getByText(/Etiketteki 1 ifade tanınmadı/u)).toBeTruthy();
    expect(screen.queryByText(claim)).toBeNull();
    await openRules();
    expect(screen.getByRole('header', { name: 'Diğer kontroller' })).toBeTruthy();
    expect(screen.getByText(claim)).toBeTruthy();
    expect(screen.getByText('Bu kontrolün kendi sonucu: Engel bulunmadı; nihai sonucu belirlemedi.')).toBeTruthy();
  });

  it('shows the outcome badge only once: other checks carry plain text, not a badge', async () => {
    updateSession({ analysis: serviceResponses.ambiguousMayContain as AnalysisResponse });
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);

    for (const outcome of ['NOT_SUITABLE', 'CAUTION', 'UNVERIFIED', 'NO_ISSUE_FOUND'] as const) {
      expect(screen.queryAllByText(t(`outcome.${outcome}`)).length).toBe(outcome === 'UNVERIFIED' ? 1 : 0);
    }
    await openRules();
    expect(screen.getByText('Bu kontrolün kendi sonucu: Engel bulunmadı; nihai sonucu belirlemedi.')).toBeTruthy();
  });

  it('keeps the missing-sodium notice and edit action in Why when the phosphate caution wins', async () => {
    const onEditNutrient = jest.fn();
    updateSession({ analysis: serviceResponses.missingSodiumWithCaution as AnalysisResponse });
    await render(<WhyScreen conditionId="kronik_bobrek" onBack={jest.fn()} onEditNutrient={onEditNutrient} />);

    expect(screen.getByLabelText('Kronik böbrek hastalığı, Dikkat')).toBeTruthy();
    expect(screen.getByText(/^Etikette “E450” yazıyor/u)).toBeTruthy();
    expect(screen.getByText('Ayrıca tuz (ya da sodyum) değeri girilmediği için bu durumun bir kısmı değerlendirilemedi.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Tuz değerini ekle' }));
    expect(onEditNutrient).toHaveBeenCalledWith('salt_g');
  });

  it('opens a cited source by its title when the service response includes a URL', async () => {
    const response = serviceResponses.registeredSource as AnalysisResponse;
    const url = 'https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng';
    const title = t('source.eu-1169-2011');
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    try {
      updateSession({ analysis: response });
      const withoutUrl = await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.queryByRole('link', { name: title })).toBeNull();
      await withoutUrl.unmount();

      const withUrl = JSON.parse(JSON.stringify(response)) as AnalysisResponse;
      withUrl.results[0].reasons[0].source.url = url;
      updateSession({ analysis: withUrl });
      await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
      await fireEvent.press(screen.getByRole('link', { name: title }));
      expect(openURL).toHaveBeenCalledWith(url);
    } finally {
      openURL.mockRestore();
    }
  });

  it('research information is under its own heading with "Bu bilgi sonucu etkilemez" (FR-8, K5)', async () => {
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
    expect(screen.getByText(t('why.researchNote'))).toBeTruthy();
    expect(screen.queryByText(/CTD/)).toBeNull();
    const research = screen.getByRole('button', { name: t('why.research') });
    expect(research.props.accessibilityState.expanded).toBe(false);
    await fireEvent.press(research);
    expect(screen.getByText(/CTD/)).toBeTruthy();
  });

  it('empty sections are hidden (amount rule: no chips, no unknown, no research)', async () => {
    await render(<WhyScreen conditionId="diyabet" onBack={jest.fn()} />);
    expect(screen.getByRole('header', { name: t('why.coverage') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('why.research') })).toBeNull();
    expect(screen.queryByText(t('why.researchNote'))).toBeNull();
  });

  it('no reasons: only the coverage section, no "no reason" placeholder', async () => {
    const response = enriched();
    response.results.find((r) => r.condition_id === 'diyabet')!.reasons = [];
    updateSession({ analysis: response });
    await render(<WhyScreen conditionId="diyabet" onBack={jest.fn()} />);
    expect(screen.queryByText(/48 g/)).toBeNull();
    expect(screen.queryByRole('button', { name: t('why.rules') })).toBeNull();
    expect(screen.getByRole('header', { name: t('why.coverage') })).toBeTruthy();
  });

  it('explains missing inputs and labels the reviewed team decision', async () => {
    await render(<WhyScreen conditionId="hipertansiyon" onBack={jest.fn()} />);
    expect(screen.getAllByText('Sonuç için tuz (ya da sodyum) değeri gerekiyor.')).toHaveLength(1);
    await openRules();
    expect(screen.getByText(new RegExp(t('why.teamDecision')))).toBeTruthy();
    expect(screen.getByText(t('source.ekip-karari'))).toBeTruthy();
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

  it('still names the condition when the list of conditions could not be fetched', async () => {
    updateSession({ catalog: [], conditionNames: { colyak: 'Çölyak' } });
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} onSelect={jest.fn()} />);
    expect(screen.getByText('Çölyak')).toBeTruthy();
    expect(screen.queryByText(t('conditions.unknownName'))).toBeNull();
  });

  it('renders no forbidden word and keeps the disclaimer', async () => {
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} />);
    expect(screen.getByText(reviewedFixture.disclaimer)).toBeTruthy();
    const texts = renderedStrings(screen.toJSON()).filter((s) => s !== reviewedFixture.disclaimer);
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

  it('an uncertainty reason gives a fixed explanation without a source or rule metadata', async () => {
    await render(<WhyScreen conditionId="kronik_bobrek" onBack={jest.fn()} />);
    expect(screen.queryByText(/· -$/)).toBeNull();
    expect(screen.getByText('Doğrulanamadı')).toBeTruthy();
    expect(screen.getByText(t('why.engineSource'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('why.rules') })).toBeNull();
  });
});
