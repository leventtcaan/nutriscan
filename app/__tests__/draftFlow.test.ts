import type { ScannedLabel } from '../src/features/scan/types';
import {
  getSession, markAbsent, resetSession, setNutrient, startFromLabel, startManual, submitText,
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
  it('takes the numbers read from the photo without asking', () => {
    startFromLabel(label);
    expect(getSession().draft).toEqual({ ingredientsText: label.ingredientsText, basis: 'per_100g', nutrition: { sugars_g: '48', salt_g: '0,3' } });
  });

  it('drops a reading that is not a number between 0 and 100', () => {
    startFromLabel({ ...label, nutrition: { sugars_g: '4B', salt_g: '480', carbohydrate_g: '-3' } });
    expect(getSession().draft.nutrition).toEqual({});
  });

  it('a new label replaces everything; the same label again keeps the corrections', () => {
    startFromLabel(label);
    setNutrient('sugars_g', '40', 'per_100g');
    startFromLabel(label);
    expect(getSession().draft.nutrition).toEqual({ sugars_g: '40', salt_g: '0,3' });
    startFromLabel({ ...label });
    expect(getSession().draft.nutrition).toEqual(label.nutrition);
  });

  it('changing the measure drops the values typed for the other one', () => {
    startFromLabel(label);
    setNutrient('sugars_g', '40', 'per_100g');
    setNutrient('salt_g', '1', 'per_100ml');
    expect(getSession().draft).toMatchObject({ basis: 'per_100ml', nutrition: { salt_g: '1' } });
    expect(getSession().draft.nutrition.sugars_g).toBeUndefined();
  });

  it('keeps salt or sodium, never both', () => {
    setNutrient('salt_g', '1', 'per_100g');
    setNutrient('sodium_g', '0,4', 'per_100g');
    expect(getSession().draft.nutrition).toEqual({ sodium_g: '0,4' });
  });

  it('"not on the label" removes the value and stops asking; typing one brings it back', () => {
    startFromLabel(label);
    markAbsent('sugars_g');
    expect(getSession().draft.nutrition).toEqual({ salt_g: '0,3' });
    expect(getSession().absent.has('sugars_g')).toBe(true);
    setNutrient('sugars_g', '3', 'per_100g');
    expect(getSession().absent.has('sugars_g')).toBe(false);
  });

  it('every change that alters the request asks for a new answer', () => {
    startFromLabel(label);
    let last = getSession().revision;
    for (const change of [() => markAbsent('salt_g'), () => submitText('Süt'), () => startManual()]) {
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
