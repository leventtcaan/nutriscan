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

  it('draws the mark round the word, not over the line under it, when the label is tilted', () => {
    const frame = { width: 1000, height: 1000 };
    const box = { x: 0.1, y: 0.1, width: 0.14, height: 0.07 };
    const { top, height } = markRect({ box, letters: 14 }, frame);
    expect(height).toBeLessThan(55);
    expect(top + height / 2).toBeCloseTo(135);
    // A phrase split over two lines: how much of it stands in the box is not known.
    expect(markRect({ box }, frame).height).toBeGreaterThan(70);
  });

  it('counts the letters only where the whole word stands in the box', () => {
    const box = (y: number) => ({ x: 0.1, y, width: 0.2, height: 0.02 });
    expect(placeWords([word('süt tozu')], () => [box(0.1), box(0.2)]).map(({ letters }) => letters)).toEqual([undefined, undefined]);
    expect(placeWords([word('süt')], () => [box(0.1), box(0.2)]).map(({ letters }) => letters)).toEqual([3, 3]);
  });
});
