import { readLabel, readQuick, type RawReading } from '../modules/label-ocr';
import { scanFront, scanLabel, TINY_PX } from '../src/features/scan/scanLabel';

jest.mock('../modules/label-ocr', () => ({ readQuick: jest.fn(), readLabel: jest.fn() }));

const reading = (...texts: string[]): RawReading => ({
  width: 1000, height: 1000, unread: [], wholeMs: 1, tilesMs: 0,
  lines: texts.map((text, index) => {
    const box = { x: 0.1, y: 0.1 + index * 0.05, width: 0.5, height: 0.04 };
    return { text, confidence: 1, box, words: text.split(' ').map((word) => ({ text: word, box })) };
  }),
});
const front = (value: RawReading | null) => {
  jest.mocked(readQuick).mockResolvedValue(value);
  return scanFront('file:///a.jpg');
};

it('gives the large words of a front', async () => {
  expect(await front(reading('ÖRNEK', 'Kakaolu gofret'))).toBe('ÖRNEK\nKakaolu gofret');
});

it('leaves a side with ingredients, or with too much print for a front, to the full reading', async () => {
  expect(await front(reading('ÖRNEK', 'İçindekiler: Şeker, süt tozu'))).toBeNull();
  expect(await front(reading('ÖRNEK', 'şeker, süt tozu, kakao '.repeat(20)))).toBeNull();
});

it('leaves everything to the full reading where the phone has no quick one', async () => {
  expect(await front(null)).toBeNull();
});

describe('print that is too small on the photo', () => {
  const read = (pixels: number, words = 20) => {
    const value = reading(Array(words).fill('gramaj').join(' '));
    value.lines[0].words.forEach(({ box }) => { box.height = pixels / value.height; });
    jest.mocked(readLabel).mockResolvedValue(value);
    return scanLabel('file:///a.jpg');
  };

  it('is told apart from print that is large enough', async () => {
    expect(await read(TINY_PX - 2)).toMatchObject({ kind: 'no_ingredients', tiny: true });
    expect(await read(TINY_PX + 2)).not.toHaveProperty('tiny');
  });

  it('is no matter of a few words: a front has small print too', async () => {
    expect(await read(TINY_PX - 2, 5)).not.toHaveProperty('tiny');
  });
});
