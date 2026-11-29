// Acceptance tests for docs/tasarim/07-mobil-uygulama.md §11.1 (summary strip, no engine strings) and §11.3
// (unverified results as one concrete action). Written before the implementation.
import type { ConditionResult } from '../src/api/types';
import {
  allUnverifiedSameCause,
  cardLine,
  summaryStrip,
} from '../src/features/results/outcomeExplanation';
import { t } from '../src/i18n';

type Mention = { id: string; raw: string; kind: 'ingredient' | 'may_contain'; match?: { method: string } };

const label = (field: string) => ({ sugars_g: 'şekerler', sodium_g: 'sodyum', salt_g: 'tuz' } as Record<string, string>)[field];

function result(partial: Partial<ConditionResult> & Pick<ConditionResult, 'condition_id' | 'outcome'>): ConditionResult {
  return {
    outcome_label_tr: '',
    reasons: [],
    coverage: { active_rules: 2, note_tr: 'Kapsam notu.' },
    ...partial,
  } as ConditionResult;
}

const engineReason = (detail: string, document: string, mentionIds: string[] = []) => ({
  rule_id: '-',
  rule_type: 'uncertainty' as const,
  outcome: 'UNVERIFIED' as const,
  detail,
  mention_ids: mentionIds,
  source: { document },
});

describe('summaryStrip', () => {
  it('counts outcomes worst first and omits zero counts', () => {
    const strip = summaryStrip([
      result({ condition_id: 'a', outcome: 'NO_ISSUE_FOUND' }),
      result({ condition_id: 'b', outcome: 'CAUTION' }),
      result({ condition_id: 'c', outcome: 'NOT_SUITABLE' }),
      result({ condition_id: 'd', outcome: 'CAUTION' }),
    ]);
    expect(strip).toEqual([
      { outcome: 'NOT_SUITABLE', count: 1 },
      { outcome: 'CAUTION', count: 2 },
      { outcome: 'NO_ISSUE_FOUND', count: 1 },
    ]);
  });
});

describe('cardLine for UNVERIFIED (§11.3, first matching row wins)', () => {
  it('no active rule: honest scope sentence and no action, even when inputs are missing', () => {
    const r = result({
      condition_id: 'diyabet', outcome: 'UNVERIFIED', missing_inputs: ['sugars_g'],
      coverage: { active_rules: 0, note_tr: 'x' },
      reasons: [engineReason('bu durum için etkin kural yok (kapsam dışı)', 'FR-13')],
    });
    expect(cardLine(r, [], label)).toEqual({ text: 'Bu durum için onaylı kural henüz yok.', action: null });
  });

  it('missing nutrient: names the field and offers to add exactly that field', () => {
    const r = result({
      condition_id: 'diyabet', outcome: 'UNVERIFIED', missing_inputs: ['sugars_g'],
      reasons: [{ rule_id: 'DM-02', rule_type: 'missing_data', outcome: 'UNVERIFIED',
        detail: 'besin tablosu gerekli → kullanıcıdan istenir', source: { document: 'Reg. (EU) No 1169/2011' } }],
    });
    expect(cardLine(r, [], label)).toEqual({
      text: 'Sonuç için şekerler değeri gerekiyor.',
      action: { kind: 'add_nutrient', field: 'sugars_g' },
    });
  });

  it('a missing sodium value asks for salt or sodium and opens the salt input', () => {
    const r = result({ condition_id: 'hipertansiyon', outcome: 'UNVERIFIED', missing_inputs: ['sodium_g'] });
    expect(cardLine(r, [], label)).toEqual({
      text: 'Sonuç için tuz (ya da sodyum) değeri gerekiyor.',
      action: { kind: 'add_nutrient', field: 'salt_g' },
    });
  });

  it('unrecognised mentions: counts them and offers to fix the text', () => {
    const r = result({
      condition_id: 'colyak', outcome: 'UNVERIFIED', unknown_mentions: ['qxzvjw', 'bugd'],
      reasons: [engineReason('tanınmayan içerik: qxzvjw, bugd', 'AGENTS.md kırmızı çizgi 3')],
    });
    expect(cardLine(r, [], label)).toEqual({
      text: 'Etiketteki 2 ifade tanınmadı; bu yüzden kesin sonuç verilemedi.',
      action: { kind: 'fix_text' },
    });
  });

  it('may-contain fallback: quotes the label phrase, no action', () => {
    const mentions: Mention[] = [{ id: 'm9', raw: 'süt', kind: 'may_contain', match: { method: 'exact' } }];
    const r = result({
      condition_id: 'laktoz_intoleransi', outcome: 'UNVERIFIED',
      reasons: [engineReason("içerebilir: süt (bu durum için 'içerebilir' kuralı yok)", 'AGENTS.md kırmızı çizgi 3', ['m9'])],
    });
    expect(cardLine(r, mentions as never, label)).toEqual({
      text: "Etikette 'süt içerebilir' uyarısı var; bu durum için ayrı bir kural tanımlı değil, ambalajı kontrol edin.",
      action: null,
    });
  });

  it('other UNVERIFIED (default rule): the rule author sentence', () => {
    const r = result({
      condition_id: 'fenilketonuri', outcome: 'UNVERIFIED',
      reasons: [{ rule_id: 'PKU-02', rule_type: 'default', outcome: 'UNVERIFIED',
        detail: 'Etikette fenilalanin kaynağı beyanı görülmedi; bu, ürünün fenilalanin içermediği anlamına gelmez.',
        source: { document: 'Reg. (EU) No 1169/2011' } }],
    });
    expect(cardLine(r, [], label)).toEqual({
      text: 'Etikette fenilalanin kaynağı beyanı görülmedi; bu, ürünün fenilalanin içermediği anlamına gelmez.',
      action: null,
    });
  });
});

describe('cardLine for decided outcomes', () => {
  it('uses the reason that decided the outcome, not the first reason', () => {
    const r = result({
      condition_id: 'colyak', outcome: 'NOT_SUITABLE',
      reasons: [
        { rule_id: 'CEL-02', rule_type: 'may_contain', outcome: 'CAUTION', detail: 'İçerebilir uyarısı var (içerebilir: yulaf)', source: { document: 'TGK' } },
        { rule_id: 'CEL-01', rule_type: 'presence', outcome: 'NOT_SUITABLE', detail: 'Gluten içeren tahıl var (bulunan: buğday unu)', source: { document: 'Reg. (EU) No 1169/2011' } },
      ],
    });
    expect(cardLine(r, [], label)).toEqual({ text: 'Gluten içeren tahıl var (bulunan: buğday unu)', action: null });
  });
});

describe('may-contain fallback is told apart by structured fields, not by detail text', () => {
  const sentence = "Etikette 'süt içerebilir' uyarısı var; bu durum için ayrı bir kural tanımlı değil, ambalajı kontrol edin.";
  const run = (detail: string, method: string, ruleType: 'uncertainty' | 'default' = 'uncertainty') => cardLine(
    result({
      condition_id: 'laktoz_intoleransi', outcome: 'UNVERIFIED',
      reasons: [{ ...engineReason(detail, 'x', ['m9']), rule_type: ruleType }],
    }),
    [{ id: 'm9', raw: 'süt', kind: 'may_contain', match: { method } }] as never,
    label,
  ).text;

  it('rewording the detail text does not change the result', () => {
    expect(run("içerebilir: süt (bu durum için 'içerebilir' kuralı yok)", 'exact')).toBe(sentence);
    expect(run('tamamen farklı bir motor cümlesi', 'exact')).toBe(sentence);
  });

  it.each(['ambiguous', 'unknown', 'abstain', 'noise'])('a %s may-contain mention is not the "no separate rule" case', (method) => {
    expect(run("içerebilir: süt (bu durum için 'içerebilir' kuralı yok)", method)).not.toMatch(/ayrı bir kural tanımlı değil/);
  });

  it('needs rule_type uncertainty', () => {
    expect(run("içerebilir: süt (bu durum için 'içerebilir' kuralı yok)", 'exact', 'default')).not.toBe(sentence);
  });
});

describe('no engine strings reach the user (§11.1 madde 7, §11.4)', () => {
  const leaks = /AGENTS\.md|FR-\d|\beu-\d|kural yok\)|kapsam dışı\)|→ kullanıcıdan istenir|^[a-zçğıöşü]/u;
  it.each([
    engineReason('bu durum için etkin kural yok (kapsam dışı)', 'FR-13'),
    engineReason('tanınan içerik yok', 'AGENTS.md kırmızı çizgi 3'),
    engineReason("içerebilir: süt (bu durum için 'içerebilir' kuralı yok)", 'AGENTS.md kırmızı çizgi 3', ['m1']),
  ])('engine reason %#', (reason) => {
    const r = result({ condition_id: 'x', outcome: 'UNVERIFIED', reasons: [reason], unknown_mentions: reason.detail.startsWith('tanınan') ? ['qq'] : undefined });
    const line = cardLine(r, [{ id: 'm1', raw: 'süt', kind: 'may_contain', match: { method: 'exact' } }] as never, label);
    expect(line.text).not.toMatch(leaks);
  });
});

describe('allUnverifiedSameCause (§11.3 single combined card)', () => {
  it('returns the shared cause when every result is unverified for the same reason', () => {
    const none = { active_rules: 0, note_tr: 'x' };
    expect(allUnverifiedSameCause([
      result({ condition_id: 'a', outcome: 'UNVERIFIED', coverage: none }),
      result({ condition_id: 'b', outcome: 'UNVERIFIED', coverage: none }),
    ])).toBe('no_rules');
  });

  it('returns null when outcomes or causes differ', () => {
    expect(allUnverifiedSameCause([
      result({ condition_id: 'a', outcome: 'UNVERIFIED', coverage: { active_rules: 0, note_tr: 'x' } }),
      result({ condition_id: 'b', outcome: 'CAUTION' }),
    ])).toBeNull();
    expect(allUnverifiedSameCause([
      result({ condition_id: 'a', outcome: 'UNVERIFIED', coverage: { active_rules: 0, note_tr: 'x' } }),
      result({ condition_id: 'b', outcome: 'UNVERIFIED', missing_inputs: ['sugars_g'] }),
    ])).toBeNull();
  });
});

describe('engine reasons are never shown as the card sentence', () => {
  it('an engine reason that no filter catches still falls back to the plain uncertain sentence', () => {
    const r = result({
      condition_id: 'x', outcome: 'UNVERIFIED',
      reasons: [engineReason('tanınan içerik yok', 'AGENTS.md kırmızı çizgi 3')],
    });
    expect(cardLine(r, [], label)).toEqual({ text: t('outcomeLine.uncertain'), action: null });
  });
});
