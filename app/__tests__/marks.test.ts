import { highlight, placeWords } from '../src/features/results/marks';

const word = (raw: string) => ({ raw, name: raw, outcome: 'NOT_SUITABLE' as const, tag: null });
const marked = (text: string, raw: string) => highlight(text, [word(raw)]).filter(({ outcome }) => outcome).map((part) => part.text);

describe('marking words', () => {
  it('marks the cited word itself, not the start of a longer one', () => {
    const parts = highlight('glutensiz yulaf, gluten.', [word('gluten')]);
    expect(parts.map((part) => part.text)).toEqual(['glutensiz yulaf, ', 'gluten', '.']);
    expect(marked('glutensiz yulaf', 'gluten')).toEqual([]);
  });

  it('finds a phrase across a line break and with Turkish capitals', () => {
    expect(marked('ŞEKER, BUĞDAY\nUNU', 'buğday unu')).toEqual(['BUĞDAY UNU']);
    expect(marked('İnek sütü', 'inek sütü')).toEqual(['İnek sütü']);
  });

  it('draws one mark when two results cite the same word', () => {
    const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.02 };
    const marks = placeWords([word('süt'), { ...word('süt'), outcome: 'CAUTION' }], () => [box]);
    expect(marks).toEqual([{ box, outcome: 'NOT_SUITABLE', tag: null }]);
  });
});
