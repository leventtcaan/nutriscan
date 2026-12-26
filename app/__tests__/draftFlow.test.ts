import type { ScannedLabel } from '../src/features/scan/types';
import {
  confirmReading, getSession, markAbsent, pendingReading, resetSession, setNutrient, startFromLabel, startManual, submitText,
  unreadLines,
} from '../src/state/session';

const label: ScannedLabel = {
  photo: { uri: 'file:///a.jpg', width: 10, height: 20 },
  lines: [],
  ingredientsText: 'Buğday unu, şeker.',
  nutrition: { sugars_g: '48', salt_g: '0,3' },
  basis: 'per_100g',
  complete: true,
};

beforeEach(() => resetSession());

describe('draft from a photo', () => {
  it('never puts a number read from the photo into the draft before the user confirms it', () => {
    startFromLabel(label);
    expect(getSession().draft).toEqual({ ingredientsText: label.ingredientsText, basis: 'per_100g', nutrition: {} });
    expect(pendingReading('sugars_g')).toBe('48');
    confirmReading('sugars_g');
    expect(getSession().draft.nutrition).toEqual({ sugars_g: '48' });
    expect(pendingReading('sugars_g')).toBeNull();
    expect(pendingReading('salt_g')).toBe('0,3');
  });

  it('asks nothing about a reading that is not a number between 0 and 100', () => {
    startFromLabel({ ...label, nutrition: { sugars_g: '4B', salt_g: '480', carbohydrate_g: '-3' } });
    for (const field of ['sugars_g', 'salt_g', 'carbohydrate_g'] as const) expect(pendingReading(field)).toBeNull();
  });

  it('a new label replaces everything; the same label again keeps the corrections', () => {
    startFromLabel(label);
    setNutrient('sugars_g', '40', 'per_100g');
    startFromLabel(label);
    expect(getSession().draft.nutrition).toEqual({ sugars_g: '40' });
    startFromLabel({ ...label });
    expect(getSession().draft.nutrition).toEqual({});
  });

  it('changing the measure drops the values typed for the other one', () => {
    startFromLabel(label);
    setNutrient('sugars_g', '40', 'per_100g');
    setNutrient('salt_g', '1', 'per_100ml');
    expect(getSession().draft).toMatchObject({ basis: 'per_100ml', nutrition: { salt_g: '1' } });
    expect(getSession().draft.nutrition.sugars_g).toBeUndefined();
  });

  it('does not accept a reading that would drop values given for the other measure', () => {
    startFromLabel(label);
    setNutrient('salt_g', '1', 'per_100ml');
    expect(confirmReading('sugars_g')).toBe(false);
    expect(getSession().draft).toMatchObject({ basis: 'per_100ml', nutrition: { salt_g: '1' } });
  });

  it('keeps salt or sodium, never both', () => {
    setNutrient('salt_g', '1', 'per_100g');
    setNutrient('sodium_g', '0,4', 'per_100g');
    expect(getSession().draft.nutrition).toEqual({ sodium_g: '0,4' });
  });

  it('"not on the label" removes the value and stops asking; typing one brings it back', () => {
    startFromLabel(label);
    confirmReading('sugars_g');
    markAbsent('sugars_g');
    expect(getSession().draft.nutrition).toEqual({});
    expect(getSession().absent.has('sugars_g')).toBe(true);
    expect(pendingReading('sugars_g')).toBeNull();
    setNutrient('sugars_g', '3', 'per_100g');
    expect(getSession().absent.has('sugars_g')).toBe(false);
  });

  it('every change that alters the request asks for a new answer', () => {
    startFromLabel(label);
    let last = getSession().revision;
    for (const change of [() => confirmReading('sugars_g'), () => markAbsent('salt_g'), () => submitText('Süt'), () => startManual()]) {
      change();
      expect(getSession().revision).toBeGreaterThan(last);
      last = getSession().revision;
    }
  });
});

describe('lines that could not be read', () => {
  it('stay unread until the user has checked the text against the pack', () => {
    startFromLabel({ ...label, complete: false });
    expect(unreadLines(getSession())).toBe(true);
    confirmReading('sugars_g');
    expect(unreadLines(getSession())).toBe(true);
    submitText(label.ingredientsText);
    expect(unreadLines(getSession())).toBe(false);
    expect(getSession().textEdited).toBe(false);
    submitText('Buğday unu, şeker. Süt içerebilir.');
    expect(getSession().textEdited).toBe(true);
  });

  it('do not carry over to a text typed by hand', () => {
    startFromLabel({ ...label, complete: false });
    startManual();
    expect(unreadLines(getSession())).toBe(false);
    expect(getSession().label).toBeNull();
  });
});
