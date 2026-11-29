import {
  buildAnalysisRequest,
  MAX_INGREDIENTS_LENGTH,
  NUTRITION_FIELDS,
  parseAmount,
  validateDraft,
} from '../src/features/review/reviewModel';
import { emptyDraft, type Draft } from '../src/state/session';

function draft(patch: Partial<Draft> = {}): Draft {
  return { ...emptyDraft, ingredientsText: 'İçindekiler: buğday unu, şeker.', ...patch };
}

describe('parseAmount', () => {
  it.each([
    ['', null],
    ['   ', null],
    ['48', 48],
    ['4,5', 4.5],
    ['4.5', 4.5],
    [' 0,30 ', 0.3],
    ['0', 0],
  ])('%p → %p', (raw, value) => {
    expect(parseAmount(raw)).toEqual({ ok: true, value });
  });

  it.each(['abc', '4,5,6', '1e3', '--1', '4.', ',5x', 'NaN', 'Infinity'])('rejects %p', (raw) => {
    expect(parseAmount(raw)).toEqual({ ok: false });
  });

  it('parses a negative number so validation can name the problem', () => {
    expect(parseAmount('-1')).toEqual({ ok: true, value: -1 });
  });
});

describe('validateDraft (07 §3 Düzeltme)', () => {
  it('a filled text with no nutrition is valid (nutrition is optional)', () => {
    expect(validateDraft(draft())).toEqual({ ingredients: null, fields: {}, valid: true });
  });

  it('empty or whitespace-only text is invalid', () => {
    expect(validateDraft(draft({ ingredientsText: '' })).ingredients).toBe('empty');
    expect(validateDraft(draft({ ingredientsText: '  \n ' })).valid).toBe(false);
  });

  it('the 8000-character API limit is enforced', () => {
    expect(MAX_INGREDIENTS_LENGTH).toBe(8000);
    expect(validateDraft(draft({ ingredientsText: 'a'.repeat(8000) })).valid).toBe(true);
    const tooLong = validateDraft(draft({ ingredientsText: 'a'.repeat(8001) }));
    expect(tooLong.ingredients).toBe('tooLong');
    expect(tooLong.valid).toBe(false);
  });

  it('names the problem of each bad field', () => {
    const v = validateDraft(draft({ nutrition: { sugars_g: 'abc', salt_g: '-1', sodium_g: '41', fat_g: '100' } }));
    expect(v.fields).toEqual({ sugars_g: 'invalid', salt_g: 'negative', sodium_g: 'tooLarge' });
    expect(v.valid).toBe(false);
  });

  it('uses the openapi limits: grams ≤ 100, sodium ≤ 40, energy has no upper limit', () => {
    const limits = Object.fromEntries(NUTRITION_FIELDS.map((f) => [f.key, f.max]));
    expect(limits).toEqual({
      energy_kcal: null,
      fat_g: 100,
      saturated_fat_g: 100,
      carbohydrate_g: 100,
      sugars_g: 100,
      protein_g: 100,
      salt_g: 100,
      sodium_g: 40,
    });
    expect(validateDraft(draft({ nutrition: { energy_kcal: '2500' } })).valid).toBe(true);
  });
});

describe('buildAnalysisRequest (FR-1, 07 §2 note 4)', () => {
  it('sends only text, nutrition and condition ids; no profile field beyond the ids', () => {
    const body = buildAnalysisRequest(draft({ nutrition: { sugars_g: '48' } }), ['colyak', 'diyabet']);
    expect(Object.keys(body).sort()).toEqual(['conditions', 'ingredients_text', 'nutrition']);
    expect(body.conditions).toEqual(['colyak', 'diyabet']);
  });

  it('leaves out every empty nutrition field (values are never invented)', () => {
    const body = buildAnalysisRequest(
      draft({ basis: 'per_100ml', nutrition: { sugars_g: '4,5', salt_g: '', fat_g: '  ' } }),
      ['diyabet'],
    );
    expect(body.nutrition).toEqual({ basis: 'per_100ml', sugars_g: 4.5 });
  });

  it('omits nutrition entirely when no value was entered', () => {
    const body = buildAnalysisRequest(draft({ nutrition: { salt_g: '' } }), ['colyak']);
    expect(body).not.toHaveProperty('nutrition');
  });

  it('keeps a zero value (zero is an entered value, not an empty one)', () => {
    expect(buildAnalysisRequest(draft({ nutrition: { sugars_g: '0' } }), ['diyabet']).nutrition).toEqual({
      basis: 'per_100g',
      sugars_g: 0,
    });
  });

  it('refuses an invalid draft or an empty selection', () => {
    expect(() => buildAnalysisRequest(draft({ ingredientsText: '' }), ['colyak'])).toThrow();
    expect(() => buildAnalysisRequest(draft({ nutrition: { sugars_g: 'x' } }), ['colyak'])).toThrow();
    expect(() => buildAnalysisRequest(draft(), [])).toThrow();
  });
});
