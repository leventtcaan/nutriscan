import conditionsFixture from '../src/api/mock/conditions.json';
import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import type { AnalysisResponse, ConditionInfo } from '../src/api/types';
import { t } from '../src/i18n';
import { unknownMentionTexts, viewFromWhy } from '../src/features/why/whyModel';

const catalog = conditionsFixture.conditions as ConditionInfo[];
const names = Object.fromEntries(catalog.map((c) => [c.condition_id, c.name_tr]));

function copy(): AnalysisResponse {
  return JSON.parse(JSON.stringify(reviewedFixture)) as AnalysisResponse;
}

function content(response: AnalysisResponse | null, conditionId: string) {
  const view = viewFromWhy(response, conditionId, catalog);
  if (view.status !== 'content') {
    throw new Error(`expected content, got ${view.status}`);
  }
  return view;
}

/** Adds an unknown mention, an allergen group and a research record to the recorded answer. */
function enriched(): AnalysisResponse {
  const response = copy();
  response.mentions.push({
    id: 'm9', raw: 'xyzabc', normalized: 'xyzabc', kind: 'ingredient', parent_id: null,
    match: { concept_id: null, concept_name_tr: null, method: 'unknown', score: null, matched_alias: null },
  });
  const wheat = response.mentions.find((m) => m.id === 'm1')!;
  wheat.allergen_group = 'gluten içeren tahıllar';
  const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
  celiac.unknown_mentions = ['m9'];
  celiac.evidence = [{ concept_id: 'en:wheat-flour', source: 'CTD', relation: 'ilişki kaydı', source_version: '2026-10', url: 'https://ctdbase.org/x' }];
  return response;
}

describe('"Neden?" view model (07 §3 Neden?, §4 rule 8)', () => {
  it('missing: no analysis in memory, or the condition is not in it', () => {
    expect(viewFromWhy(null, 'colyak', catalog)).toEqual({ status: 'missing' });
    expect(viewFromWhy(copy(), 'olmayan_durum', catalog)).toEqual({ status: 'missing' });
  });

  it('header: name from the catalog, label from the outcome enum (never from outcome_label_tr)', () => {
    const response = copy();
    const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
    celiac.outcome = 'NO_ISSUE_FOUND';
    celiac.outcome_label_tr = 'Uygun değil';
    const view = content(response, 'colyak');
    expect(view.name).toBe(names.colyak);
    expect(view.outcome).toBe('NO_ISSUE_FOUND');
    expect(view.summary).toBe(t('outcomeLine.fallback.NO_ISSUE_FOUND'));
    expect(view.accessibilityLabel).toBe(`${names.colyak}, Engel bulunmadı`);
  });

  it('uses a readable fallback when the catalog lacks the name', () => {
    const view = viewFromWhy(copy(), 'colyak', []);
    expect(view.status === 'content' && view.name).toBe(t('conditions.unknownName'));
  });

  it('says the reason plainly, keeps the rule sentence apart and puts rule identity and version next to a readable source title', () => {
    const view = content(copy(), 'colyak');
    expect(view.reasons).toEqual(['Etikette “buğday unu” yazıyor.']);
    expect(view.fullReasons).toEqual(['Gluten ya da gluten içeren tahıldan yapılmış içerik var']);
    expect(view.sources).toEqual([{
      title: t('source.eu-1169-2011'), section: 'Ek II md. 1', url: null, teamDecision: false,
      rules: [{ id: 'CEL-01', version: '1' }],
    }]);
  });

  it('retains the title of a source without a section', () => {
    const response = copy();
    response.results[0].reasons[0].source = { document: 'eu-1169-2011' };
    expect(content(response, 'colyak').sources[0]).toMatchObject({ title: t('source.eu-1169-2011'), section: null });
  });

  it('sources: distinct, in order of first appearance, with their link and each rule trace', () => {
    const response = copy();
    const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
    const first = celiac.reasons[0];
    celiac.reasons = [
      first,
      { ...first, rule_id: 'CEL-02', source: { document: 'tgk-etiketleme-2017', section: null, url: 'https://example.test/tgk' } },
      { ...first, rule_id: 'CEL-03' },
    ];
    expect(content(response, 'colyak').sources).toEqual([
      { title: t('source.eu-1169-2011'), section: 'Ek II md. 1', url: null, teamDecision: false,
        rules: [{ id: 'CEL-01', version: '1' }, { id: 'CEL-03', version: '1' }] },
      { title: t('source.tgk-etiketleme-2017'), section: null, url: 'https://example.test/tgk', teamDecision: false,
        rules: [{ id: 'CEL-02', version: '1' }] },
    ]);
  });

  it('a forbidden detail is replaced by an outcome-appropriate summary, with the source trace preserved', () => {
    const response = copy();
    // A claim has no plain sentence here, so the rule's own one would be shown.
    Object.assign(response.results.find((r) => r.condition_id === 'colyak')!.reasons[0], { rule_type: 'claim', detail: 'Bu ürün güvenlidir' });
    const view = content(response, 'colyak');
    expect(view.reasons).toEqual([]);
    expect(view.fullReasons).toEqual([]);
    expect(view.summary).toBe(t('outcomeLine.fallback.NOT_SUITABLE'));
    expect(view.sources[0].rules).toEqual([{ id: 'CEL-01', version: '1' }]);
  });

  it('matched mentions: the mentions the reasons name, deduplicated, with concept and allergen group', () => {
    const response = enriched();
    const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
    celiac.reasons = [celiac.reasons[0], { ...celiac.reasons[0], rule_id: 'CEL-09', mention_ids: ['m1', 'm5.1', 'yok'] }];
    expect(content(response, 'colyak').matched).toEqual([
      { id: 'm1', text: 'buğday unu', concept: null, allergenGroup: 'gluten içeren tahıllar' },
      { id: 'm5.1', text: 'E102', concept: 'Tartrazin', allergenGroup: null },
    ]);
  });

  it('simulator finding: an unknown mention named by an uncertainty reason is not a matched chip', () => {
    const response = enriched();
    const celiac = response.results.find((r) => r.condition_id === 'colyak')!;
    celiac.reasons.push({ rule_id: '-', rule_type: 'uncertainty', outcome: 'UNVERIFIED', detail: 'tanınmayan içerik: xyzabc', mention_ids: ['m9'], source: { document: 'AGENTS.md kırmızı çizgi 3' } });
    const view = content(response, 'colyak');
    expect(view.matched.map((m) => m.id)).toEqual(['m1']);
    expect(view.unknown).toEqual(['xyzabc']);
  });

  it('simulator finding: the "-" rule id placeholder is not shown', () => {
    const view = content(copy(), 'kronik_bobrek');
    expect(view.reasons).toEqual([t('outcomeLine.noRules')]);
    expect(view.hasUncertainty).toBe(true);
    expect(view.sources).toEqual([]);
    expect(content(copy(), 'colyak').sources[0].rules[0].id).toBe('CEL-01');
  });

    it('a reason without mention ids adds no chip (amount rules)', () => {
    expect(content(copy(), 'diyabet').matched).toEqual([]);
  });

  it('unknown mentions: the raw text of the ids this result names; unresolvable ids are skipped', () => {
    const response = enriched();
    response.results.find((r) => r.condition_id === 'colyak')!.unknown_mentions = ['m9', 'yok'];
    expect(content(response, 'colyak').unknown).toEqual(['xyzabc']);
    expect(content(response, 'diyabet').unknown).toEqual([]);
  });

  it('coverage note and missing inputs (as screen labels) are carried', () => {
    const view = content(copy(), 'hipertansiyon');
    const recorded = reviewedFixture.results.find((r) => r.condition_id === 'hipertansiyon')!;
    expect(view.coverageNote).toBe(recorded.coverage.note_tr);
    expect(view.reasons).toEqual(['Sonuç için tuz (ya da sodyum) değeri gerekiyor.']);
  });

  it('a coverage note with a forbidden word is replaced by a fixed line (review finding)', () => {
    const response = copy();
    response.results.find((r) => r.condition_id === 'colyak')!.coverage.note_tr = 'Tetikleyici maddeler kontrol edilir';
    const view = viewFromWhy(response, 'colyak', []);
    expect(view.status === 'content' && view.coverageNote).toBe(t('coverage.hidden'));
  });

    it('research: CTD/JECFA records only from evidence; none → empty list', () => {
    expect(content(enriched(), 'colyak').research).toEqual([
      { source: 'CTD', relation: 'ilişki kaydı', version: '2026-10', url: 'https://ctdbase.org/x' },
    ]);
    expect(content(copy(), 'colyak').research).toEqual([]);
  });

  it('a research relation with a forbidden word is hidden', () => {
    const response = enriched();
    response.results.find((r) => r.condition_id === 'colyak')!.evidence![0].relation = 'kanseri tetikler';
    expect(content(response, 'colyak').research[0].relation).toBeNull();
  });

  it('empty reasons give an empty list (the screen then shows only the coverage section)', () => {
    const response = copy();
    response.results.find((r) => r.condition_id === 'colyak')!.reasons = [];
    const view = content(response, 'colyak');
    expect(view.reasons).toEqual([]);
    expect(view.sources).toEqual([]);
    expect(view.coverageNote.length).toBeGreaterThan(0);
  });
});

describe('unknownMentionTexts (07 §2 note 5: "Metni düzelt" lists them)', () => {
  it('distinct raw texts of every unknown mention named by any result, in mention order', () => {
    const response = enriched();
    response.mentions.push({
      id: 'm10', raw: 'qwerty', normalized: 'qwerty', kind: 'ingredient', parent_id: null,
      match: { method: 'unknown' },
    });
    response.results.find((r) => r.condition_id === 'diyabet')!.unknown_mentions = ['m10', 'm9'];
    expect(unknownMentionTexts(response)).toEqual(['xyzabc', 'qwerty']);
  });

  it('two unknown mentions with the same text are listed once', () => {
    const response = enriched();
    response.mentions.push({ id: 'm11', raw: 'xyzabc', normalized: 'xyzabc', kind: 'ingredient', parent_id: null, match: { method: 'unknown' } });
    response.results.find((r) => r.condition_id === 'diyabet')!.unknown_mentions = ['m11'];
    expect(unknownMentionTexts(response)).toEqual(['xyzabc']);
  });

    it('none in memory, or none named → empty', () => {
    expect(unknownMentionTexts(null)).toEqual([]);
    expect(unknownMentionTexts(copy())).toEqual([]);
  });
});
