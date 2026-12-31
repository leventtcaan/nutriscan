import { useCallback, useEffect, useRef, useState } from 'react';
import { aimCamera, canFocusCamera, focusCamera, settleCamera } from '../../../modules/label-ocr';

/** A search of the lens takes about half a second; in bad light it may never end, and then the photo is taken anyway. */
export const PATIENCE_MS = 900;

interface Lens {
  /** Larger on the screen, for small print. */
  zoomed: boolean;
  toggleZoom: () => void;
  /** The place that was tapped, as parts of the picture. `key` tells one tap from the next. */
  spot: { x: number; y: number; key: number } | null;
  focusAt: (x: number, y: number) => void;
  /** Resolves when a photo taken now would be sharp. */
  settle: () => Promise<void>;
  /** What the last photo gave. When nothing was read, the lens or the size of the print says which way to move the phone. */
  note: (read: boolean, tiny?: boolean) => void;
  move: 'back' | 'nearer' | null;
}

/**
 * Keeps the camera in focus on small print. A lens has a nearest distance, and people go nearer than that because the print
 * looks small on the screen. So for the ingredients the picture is enlarged: they stay further away, where it is sharp.
 *
 * `close`: the next photo is of small print. `pack` changes with every other pack, and the zoom starts anew with it.
 */
export function useLens({ ready, close, pack }: { ready: boolean; close: boolean; pack: string | null }): Lens {
  const [zoomed, setZoomed] = useState(close);
  const [move, setMove] = useState<Lens['move']>(null);
  const [spot, setSpot] = useState<Lens['spot']>(null);
  const nearest = useRef(false);
  const taps = useRef(0);

  useEffect(() => {
    setZoomed(close);
    setMove(null);
  }, [close, pack]);

  useEffect(() => {
    setSpot(null);
    if (ready && canFocusCamera) void aimCamera(zoomed);
  }, [ready, zoomed]);

  const settle = useCallback(async () => {
    if (canFocusCamera) nearest.current = (await settleCamera(PATIENCE_MS))?.nearest ?? false;
  }, []);

  const note = useCallback((read: boolean, tiny = false) => {
    if (!canFocusCamera) return;
    const near = !read && nearest.current;
    setMove(near ? 'back' : !read && tiny ? 'nearer' : null);
    if (near) setZoomed(true);
  }, []);

  return {
    zoomed,
    toggleZoom: () => setZoomed((now) => !now),
    spot,
    focusAt: (x, y) => {
      setSpot({ x, y, key: ++taps.current });
      void focusCamera(x, y);
    },
    settle,
    note,
    move,
  };
}
