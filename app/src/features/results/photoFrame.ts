import type { Box, Photo } from '../scan/types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FrameOptions {
  photo: Photo;
  /** The part of the screen where the photo is visible. */
  viewport: { width: number; height: number };
  /** What must be in view, for example every box of a phrase split over two lines. Empty shows the whole photo. */
  focus: readonly Box[];
  /** Kept free for the buttons over the photo. */
  top?: number;
  /** The strip at the bottom that the panel's rounded corners cover. */
  bottom?: number;
  /** Wanted height of the focused line on screen. */
  lineHeight?: number;
}

const MAX_ZOOM = 5;
const PADDING = 40;

export function union(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Where the whole photo is drawn, in viewport points. The marks use the same rectangle, so they cannot drift from it. */
export function photoFrame({ photo, viewport, focus, top = 0, bottom = 0, lineHeight = 22 }: FrameOptions): Rect {
  // The whole width of the label is the least: filling a tall area with a wide photo would cut every line in half.
  const fit = viewport.width / photo.width;
  const base = { width: viewport.width, height: photo.height * fit };
  const area = union(focus);
  const free = Math.max(viewport.height - top - bottom, 1);
  const zoom = area ? clamp(Math.min(
    lineHeight / Math.max(Math.min(...focus.map((box) => box.height)) * base.height, 1),
    Math.max(viewport.width - 2 * PADDING, 1) / Math.max(area.width * base.width, 1),
    Math.max(free - 2 * PADDING, 1) / Math.max(area.height * base.height, 1),
  ), 1, MAX_ZOOM) : 1;

  const width = base.width * zoom;
  const height = base.height * zoom;
  const target = area ?? { x: 0, y: 0, width: 1, height: 1 };
  return {
    width,
    height,
    x: clamp(viewport.width / 2 - (target.x + target.width / 2) * width, viewport.width - width, 0),
    // Near the photo's lower edge it may end above the covered strip, so the focused line never hides behind the panel.
    y: height <= free ? top + (free - height) / 2 : clamp(top + free / 2 - (target.y + target.height / 2) * height, viewport.height - bottom - height, 0),
  };
}

export function project(frame: Rect, box: Box): Rect {
  return {
    x: frame.x + box.x * frame.width,
    y: frame.y + box.y * frame.height,
    width: box.width * frame.width,
    height: box.height * frame.height,
  };
}
