import type { AnalysisResponse, ConditionResult, Outcome } from '../src/api/types';
import { fullReason, shortReason } from '../src/features/results/outcomeExplanation';
import { viewFromAnalysis } from '../src/features/results/resultsModel';
import { viewFromWhy } from '../src/features/why/whyModel';

type Reason = ConditionResult['reasons'][number];
const mentions = [
  { id: 'm1', raw: 'Bugday Unu', normalized: 'bugday unu', kind: 'ingredient', match: { method: 'fuzzy', concept_id: 'en:wheat-flour', concept_name_tr: 'buğday unu', matched_alias: 'buğday unu' } },
  { id: 'm2', raw: 'süt', normalized: 'süt', kind: 'may_contain', match: { method: 'exact', concept_id: 'en:milk', concept_name_tr: 'Süt', matched_alias: 'süt' } },
  { id: 'm3', raw: 'yulaf kepeği', normalized: 'yulaf kepeği', kind: 'ingredient', match: { method: 'exact', concept_id: 'en:oat-bran', concept_name_tr: 'oat bran', matched_alias: 'yulaf kepeği' } },
  { id: 'm4', raw: 'aspartam', normalized: 'aspartam', kind: 'ingredient', match: { method: 'exact', concept_id: 'E951', concept_name_tr: 'Aspartam', matched_alias: 'aspartam' } },
] as AnalysisResponse['mentions'];

const reason = (rule_type: Reason['rule_type'], outcome: Outcome, detail: string, mention_ids: string[] = []): Reason => ({
  rule_id: 'X-01', rule_version: '1', rule_type, outcome, detail, mention_ids, source: { document: 'ekip-karari' },
} as Reason);

function answer(condition_id: string, outcome: Outcome, reasons: Reason[], missing_inputs: string[] = []): AnalysisResponse {
  return {
    request_id: 'r', versions: {}, mentions, disclaimer: '',
    results: [{
      condition_id, outcome, reasons, missing_inputs, unknown_mentions: [],
      coverage: { active_rules: 1, note_tr: 'DEMO: kurallar ekip onayı bekliyor. Etikette beyan edilen sülfitler.' },
    }],
  } as unknown as AnalysisResponse;
}
function card(...args: Parameters<typeof answer>) {
  const view = viewFromAnalysis(answer(...args), [], []);
  if (view.status !== 'content') throw new Error('expected content');
  return view.cards[0];
}
function why(...args: Parameters<typeof answer>) {
  const view = viewFromWhy(answer(...args), args[0], []);
  if (view.status !== 'content') throw new Error('expected content');
  return view;
}

describe('the card says it in plain words', () => {
  it.each([
    ['colyak', 'NOT_SUITABLE', reason('presence', 'NOT_SUITABLE', 'Resmî cümle (bulunan: Bugday Unu)', ['m1']), 'Etikette “buğday unu” diye okudum.'],
    ['laktoz_intoleransi', 'CAUTION', reason('may_contain', 'CAUTION', 'Resmî cümle (içerebilir: süt)', ['m2']), '“süt içerebilir” uyarısı var.'],
    ['colyak', 'NO_ISSUE_FOUND', reason('claim', 'NO_ISSUE_FOUND', 'Resmî cümle (beyan: glutensiz)'), '“Glutensiz” yazıyor ve gluten kaynağı görünmüyor.'],
    ['colyak', 'UNVERIFIED', reason('default', 'UNVERIFIED', 'Resmî cümle (varsayılan)'), 'Gluten görünmüyor ama “glutensiz” de yazmıyor.'],
    ['laktoz_intoleransi', 'UNVERIFIED', reason('default', 'UNVERIFIED', 'Resmî (varsayılan)'), 'Süt görünmüyor. Bu, laktoz olmadığını kanıtlamaz.'],
    ['sulfit_hassasiyeti', 'UNVERIFIED', reason('default', 'UNVERIFIED', 'Resmî (varsayılan)'), 'Etikette sülfit yazmıyor. Az miktarda bulunabilir.'],
    ['fenilketonuri', 'UNVERIFIED', reason('presence', 'UNVERIFIED', 'Resmî (bulunan: aspartam)', ['m4']), 'Etikette “aspartam” yazıyor. Bu, kesin sonuç vermeye yetmiyor.'],
  ] as const)('%s %s', (condition, outcome, given, expected) => {
    expect(card(condition, outcome, [given]).line.text).toBe(expected);
    expect(why(condition, outcome, [given]).reasons).toEqual([expected]);
  });

  it('keeps the short sentence of an allergy rule', () => {
    const given = reason('default', 'UNVERIFIED', 'Yumurta görünmüyor; bu, üründe bulunmadığını kanıtlamaz. (varsayılan)');
    expect(card('yumurta_alerjisi', 'UNVERIFIED', [given]).line.text).toBe('Yumurta görünmüyor; bu, üründe bulunmadığını kanıtlamaz.');
  });

  it('claims the label says so only when it was read exactly that way', () => {
    expect(card('colyak', 'NOT_SUITABLE', [reason('presence', 'NOT_SUITABLE', 'x', ['m3'])]).line.text).toBe('Etikette “yulaf kepeği” yazıyor.');
    const misread = mentions.map((mention) => ({ ...mention, kind: 'may_contain' as const }));
    const response = { ...answer('colyak', 'CAUTION', [reason('may_contain', 'CAUTION', 'x', ['m1'])]), mentions: misread };
    const view = viewFromAnalysis(response, [], []);
    expect(view.status === 'content' && view.cards[0].line.text).toBe('“buğday unu içerebilir” diye okudum.');
  });

  it('says what was looked at for another default, without the demo prefix', () => {
    expect(card('fenilketonuri', 'UNVERIFIED', [reason('default', 'UNVERIFIED', 'Resmî (varsayılan)')]).line.text)
      .toBe('Şuna baktık: Etikette beyan edilen sülfitler.');
  });

  it.each([
    ['another claim', reason('claim', 'CAUTION', 'Şekersiz beyanı var (beyan: sekersiz)')],
    ['a rule type this version does not know', reason('new_type' as never, 'CAUTION', 'Şekersiz beyanı var (varsayılan)')],
    ['a presence rule whose words are missing', reason('presence', 'CAUTION', 'Şekersiz beyanı var (bulunan: a (b))', ['m99'])],
  ])('falls back to the full sentence for %s, without engine words', (_, given) => {
    expect(card('yeni_durum', 'CAUTION', [given]).line.text).toBe('Şekersiz beyanı var');
  });
});

describe('a few words for the shopping list', () => {
  const short = (...args: Parameters<typeof answer>) => {
    const response = answer(...args);
    return shortReason(response.results[0], response.mentions, (field) => ({ sugars_g: 'şeker', salt_g: 'tuz', sodium_g: 'sodyum' })[field] ?? field);
  };
  it.each([
    ['colyak', 'gluten görünmüyor, kesin değil'], ['laktoz_intoleransi', 'süt görünmüyor, kesin değil'],
    ['sulfit_hassasiyeti', 'sülfit yazmıyor, kesin değil'], ['yumurta_alerjisi', 'yumurta görünmüyor, kesin değil'], ['bilinmeyen', 'kesin değil'],
  ])('default, %s', (condition, expected) => {
    expect(short(condition, 'UNVERIFIED', [reason('default', 'UNVERIFIED', 'x (varsayılan)')])).toBe(expected);
  });
  it('keeps "içerebilir" when no rule for traces exists', () => {
    const fallback = { ...reason('uncertainty', 'CAUTION', 'içerebilir: süt', ['m2']), rule_id: '-' } as Reason;
    expect(short('hipertansiyon', 'CAUTION', [fallback])).toBe('süt içerebilir');
  });
  it('names the word, the trace, the missing number and the amount', () => {
    expect(short('laktoz_intoleransi', 'CAUTION', [reason('presence', 'CAUTION', 'x', ['m1', 'm3'])])).toBe('buğday unu, yulaf kepeği');
    expect(short('laktoz_intoleransi', 'CAUTION', [reason('may_contain', 'CAUTION', 'x', ['m2'])])).toBe('süt içerebilir');
    expect(short('hipertansiyon', 'UNVERIFIED', [reason('missing_data', 'UNVERIFIED', 'x')], ['sodium_g'])).toBe('tuz değeri eksik');
    expect(short('diyabet', 'CAUTION', [reason('amount', 'CAUTION', 'şekerler 40 g / 100 g (5 g sınırının üstünde)')])).toBe('şekerler 40 g / 100 g');
  });
});

describe('names', () => {
  it('shows the recognised spelling of a misread word and the label\'s own word otherwise, never an English name', () => {
    expect(card('colyak', 'NOT_SUITABLE', [reason('presence', 'NOT_SUITABLE', 'x', ['m1', 'm3'])]).words).toEqual(['buğday unu', 'yulaf kepeği']);
  });

  it('names a misread word by its right spelling, without a step from one to the other', () => {
    const { matched } = why('colyak', 'NOT_SUITABLE', [reason('presence', 'NOT_SUITABLE', 'x', ['m1', 'm3'])]);
    expect(matched.map(({ text, concept }) => [text, concept])).toEqual([['buğday unu', null], ['yulaf kepeği', null]]);
  });
});

describe('"Kural özeti" and "Neye baktık?"', () => {
  it('holds the full sentence of every rule without the engine\'s brackets', () => {
    const view = why('colyak', 'NOT_SUITABLE', [reason('presence', 'NOT_SUITABLE', 'Tahıl eşleşti; ölçüm değildir (bulunan: Bugday Unu)', ['m1'])]);
    expect(view.fullReasons).toEqual(['Tahıl eşleşti; ölçüm değildir']);
    expect(view.coverageNote).toBe('Etikette beyan edilen sülfitler.');
  });

  it('strips only the engine suffix at the end', () => {
    expect(fullReason(reason('claim', 'CAUTION', 'Beyan var (≤ 20 mg/kg) (beyan: glutensiz)'))).toBe('Beyan var (≤ 20 mg/kg)');
    expect(fullReason(reason('missing_data', 'UNVERIFIED', 'Değer yok (besin tablosu gerekli → kullanıcıdan istenir)'))).toBe('Değer yok');
    expect(fullReason(reason('amount', 'CAUTION', 'şekerler 40 g / 100 g (5 g sınırının üstünde)'))).toBe('şekerler 40 g / 100 g (5 g sınırının üstünde)');
  });
});

describe('diabetes asks for sugar only', () => {
  const missing = (detail: string) => reason('missing_data', 'UNVERIFIED', `${detail} (besin tablosu gerekli → kullanıcıdan istenir)`);

  it('names and asks sugar when both are missing', () => {
    const result = card('diyabet', 'UNVERIFIED', [missing('Karbonhidrat yok'), missing('Şeker yok')], ['carbohydrate_g', 'sugars_g']);
    expect(result.line).toEqual({ text: 'Sonuç için şeker değeri gerekiyor.', action: { kind: 'add_nutrient', field: 'sugars_g' } });
  });

  it('with sugar given, says why there is still no result instead of asking for carbohydrate', () => {
    const args = ['diyabet', 'UNVERIFIED', [missing('Karbonhidrat yok'), reason('amount', 'UNVERIFIED', 'şekerler 2 g / 100 g (≤ 5 g)')], ['carbohydrate_g']] as Parameters<typeof answer>;
    expect(card(...args)).toMatchObject({ headline: 'Şeker düşük: 2 g', label: 'Doğrulanamadı' });
    expect(card(...args).line).toEqual({
      text: 'Uygunluğu ne kadar yendiğine bağlı.', action: null,
    });
    const view = why(...args);
    expect(view.neededField).toBeNull();
    expect(view.reasons).toHaveLength(1);
    expect(view.fullReasons).toContain('Karbonhidrat yok');
  });

  it('adds no carbohydrate question to a caution', () => {
    const result = card('diyabet', 'CAUTION', [missing('Karbonhidrat yok'), reason('amount', 'CAUTION', 'şekerler 40 g')], ['carbohydrate_g']);
    expect(result.missingNutrition).toBeNull();
  });

  it('still asks when carbohydrate is the only thing a rule reads', () => {
    expect(card('yeni', 'UNVERIFIED', [missing('Karbonhidrat yok')], ['carbohydrate_g']).line.action).toEqual({ kind: 'add_nutrient', field: 'carbohydrate_g' });
  });
});
