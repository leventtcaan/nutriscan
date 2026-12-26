import { photoFrame, project, union } from '../src/features/results/photoFrame';

const photo = { uri: 'file:///label.jpg', width: 1000, height: 2000 };
const viewport = { width: 400, height: 500 };
const word = { x: 0.4, y: 0.3, width: 0.2, height: 0.02 };

describe('photoFrame: one transform places both the photo and its marks', () => {
  it.each([
    ['a word in the middle', [word]],
    ['a word at the left edge', [{ ...word, x: 0 }]],
    ['a word at the bottom right corner', [{ x: 0.8, y: 0.98, width: 0.2, height: 0.02 }]],
    ['a phrase split over two lines', [{ x: 0.75, y: 0.3, width: 0.2, height: 0.02 }, { x: 0.05, y: 0.33, width: 0.3, height: 0.02 }]],
  ])('keeps %s inside the visible area and never shows past the photo edge', (_, boxes) => {
    const frame = photoFrame({ photo, viewport, focus: boxes });
    expect(frame.x).toBeLessThanOrEqual(0.001);
    expect(frame.y).toBeLessThanOrEqual(0.001);
    expect(frame.x + frame.width).toBeGreaterThanOrEqual(viewport.width - 0.001);
    expect(frame.y + frame.height).toBeGreaterThanOrEqual(viewport.height - 0.001);
    for (const box of boxes) {
      const rect = project(frame, box);
      expect(rect.x).toBeGreaterThanOrEqual(-0.001);
      expect(rect.y).toBeGreaterThanOrEqual(-0.001);
      expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width + 0.001);
      expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height + 0.001);
    }
  });

  it('keeps a line at the very bottom of the photo above the strip the panel covers', () => {
    const box = { x: 0, y: 0.98, width: 1, height: 0.02 };
    const rect = project(photoFrame({ photo, viewport, focus: [box], bottom: 28 }), box);
    expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height - 28 + 0.001);
  });

  it('keeps the photo proportions, zooms in on a word and covers the area for a landscape photo too', () => {
    const close = photoFrame({ photo, viewport, focus: [word] });
    expect(close.width / close.height).toBeCloseTo(0.5);
    expect(close.width).toBeGreaterThan(viewport.width * 1.3);
    const wide = photoFrame({ photo: { ...photo, width: 2000, height: 1000 }, viewport, focus: [] });
    expect(wide.height).toBeCloseTo(viewport.height);
    expect(wide.width / wide.height).toBeCloseTo(2);
  });

  it('projects a box with the very numbers the photo is drawn with', () => {
    expect(project({ x: -100, y: -50, width: 1000, height: 2000 }, word)).toEqual({ x: 300, y: 550, width: 200, height: 40 });
    const all = union([{ x: 0.1, y: 0.1, width: 0.1, height: 0.1 }, { x: 0.5, y: 0.3, width: 0.2, height: 0.1 }])!;
    expect(all.x).toBeCloseTo(0.1);
    expect(all.width).toBeCloseTo(0.6);
    expect(all.height).toBeCloseTo(0.3);
    expect(union([])).toBeNull();
  });
});
