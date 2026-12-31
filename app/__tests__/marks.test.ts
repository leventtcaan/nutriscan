import { markRect } from '../src/components/PhotoStage';
import { placeWords, wholePhrase } from '../src/features/results/marks';

const word = (raw: string) => ({ raw, name: raw, outcome: 'NOT_SUITABLE' as const, tag: null });

describe('marking words', () => {
  it('finds the word itself, not the start of a longer one', () => {
    expect(wholePhrase('glutensiz yulaf, gluten.', 'gluten')).toBe(17);
    expect(wholePhrase('glutensiz yulaf', 'gluten')).toBe(-1);
  });

  it('draws one mark when two results cite the same word', () => {
    const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.02 };
    const marks = placeWords([word('süt'), { ...word('süt'), outcome: 'CAUTION' }], () => [box]);
    expect(marks).toEqual([{ box, outcome: 'NOT_SUITABLE', tag: null, letters: 3 }]);
  });

  it('writes one note once on a photo, whichever words it stands for', () => {
    const boxes: Record<string, number> = { 'süt tozu': 0.1, 'peynir altı suyu': 0.2, tereyağı: 0.3, 'buğday unu': 0.4 };
    const words = Object.keys(boxes).map((raw) => ({ ...word(raw), tag: raw === 'buğday unu' ? 'gluten' : 'süt' }));
    const marks = placeWords(words, (raw) => [{ x: 0.1, y: boxes[raw], width: 0.2, height: 0.02 }]);
    expect(marks.map(({ tag }) => tag)).toEqual(['süt', null, null, 'gluten']);
  });

  it('draws no second mark inside a mark, but never hides a stronger one', () => {
    const outer = { x: 0.1, y: 0.1, width: 0.4, height: 0.02 };
    const inner = { x: 0.25, y: 0.1, width: 0.08, height: 0.02 };
    const place = (raw: string) => [raw === 'süt' ? inner : outer];
    const whole = { ...word('yağsız süt tozu'), tag: 'süt' };
    expect(placeWords([whole, word('süt')], place).map(({ box }) => box)).toEqual([outer]);
    expect(placeWords([{ ...word('süt'), tag: 'süt' }, word('yağsız süt tozu')], place)).toMatchObject([{ box: outer, tag: 'süt' }]);
    expect(placeWords([{ ...whole, outcome: 'CAUTION' }, word('süt')], place).map(({ outcome }) => outcome)).toEqual(['CAUTION', 'NOT_SUITABLE']);
    expect(placeWords([word('süt'), { ...whole, outcome: 'CAUTION' }], place).map(({ outcome }) => outcome)).toEqual(['NOT_SUITABLE', 'CAUTION']);
  });

  it('draws the mark round the word, not over the line under it, when the label is tilted', () => {
    const frame = { width: 1000, height: 1000 };
    const box = { x: 0.1, y: 0.1, width: 0.14, height: 0.07 };
    const { top, height } = markRect({ box, letters: 14 }, frame);
    expect(height).toBeLessThan(55);
    expect(top + height / 2).toBeCloseTo(135);
    // A phrase split over two lines: how much of it stands in the box is not known.
    expect(markRect({ box }, frame).height).toBeGreaterThan(70);
  });

  it('leaves the letters beside the word readable', () => {
    const frame = { width: 1000, height: 1000 };
    const { left, width } = markRect({ box: { x: 0.3, y: 0.3, width: 0.1, height: 0.02 } }, frame);
    // The space before the next word is about 5 points wide here.
    expect(300 - left).toBeLessThan(3);
    expect(left + width - 400).toBeLessThan(3);
  });

  it('counts the letters only where the whole word stands in the box', () => {
    const box = (y: number) => ({ x: 0.1, y, width: 0.2, height: 0.02 });
    expect(placeWords([word('süt tozu')], () => [box(0.1), box(0.2)]).map(({ letters }) => letters)).toEqual([undefined, undefined]);
    expect(placeWords([word('süt')], () => [box(0.1), box(0.2)]).map(({ letters }) => letters)).toEqual([3, 3]);
  });
});
