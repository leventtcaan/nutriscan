import type { RawReading } from '../modules/label-ocr';
import { parseReading } from '../src/features/scan/parseReading';

const raw: RawReading = {
  width: 1200, height: 1600, unread: [], wholeMs: 10, tilesMs: 20,
  lines: [{
    text: 'İçindekiler: Şeker, tuz.', confidence: 0.98,
    box: { x: 0.1, y: 0.2, width: 0.7, height: 0.03 },
    words: [{ text: 'Şeker,', box: { x: 0.4, y: 0.2, width: 0.1, height: 0.03 } }],
  }],
};

it('cannot claim a complete reading when the engine cannot report unread text regions', () => {
  const result = parseReading({ ...raw, unreadDetectionAvailable: false }, 'file:///label.jpg');
  expect(result.kind).toBe('label');
  if (result.kind !== 'label') throw new Error('Expected a label.');
  expect(result.label.ingredientsText).toContain('Şeker, tuz.');
  expect(result.label.complete).toBe(false);
});

it('preserves the existing Apple reader completeness check', () => {
  const result = parseReading(raw, 'file:///label.jpg');
  expect(result.kind).toBe('label');
  if (result.kind !== 'label') throw new Error('Expected a label.');
  expect(result.label.complete).toBe(true);
});

it('keeps readable general text distinct from an unreadable image', () => {
  const general = { ...raw, unreadDetectionAvailable: false, lines: [{ ...raw.lines[0], text: 'Serin ve kuru yerde saklayınız.' }] };
  expect(parseReading(general, 'file:///label.jpg')).toMatchObject({ kind: 'no_ingredients' });
  expect(parseReading({ ...general, lines: [] }, 'file:///label.jpg')).toEqual({ kind: 'unreadable' });
});
