import { fold } from './fold';
import { union } from './geometry';
import type { Box, LocateText, TextLine } from './types';

interface Piece {
  text: string;
  line: number;
  box: Box;
}

/** One box per line for every place the phrase stands. Places in the ingredients come first; others only if there are none. */
export const locateText: LocateText = (label, text) => {
  const wanted = split(text).join('');
  if (!wanted) return [];
  const inside = find(label.lines.filter((line) => line.inIngredients), wanted);
  return inside.length ? inside : find(label.lines, wanted);
};

const split = (text: string) => fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];

function find(lines: TextLine[], wanted: string): Box[] {
  const pieces = lines.flatMap((line, index) => wordsOf(line).flatMap(({ text, box }) =>
    split(text).map((part): Piece => ({ text: part, line: index, box }))));
  const found: Box[] = [];
  for (let start = 0; start < pieces.length; start++) {
    // Compared without spaces, so "Cevi-" + "zi" and words the engine split or glued still match.
    let joined = '';
    let end = start;
    while (end < pieces.length && joined.length < wanted.length) joined += pieces[end++].text;
    if (joined !== wanted) continue;
    const match = pieces.slice(start, end);
    for (const line of new Set(match.map((piece) => piece.line))) {
      found.push(union(match.filter((piece) => piece.line === line).map((piece) => piece.box)));
    }
    start = end - 1;
  }
  return found;
}

function wordsOf(line: TextLine): { text: string; box: Box }[] {
  if (line.words?.length) return line.words;
  return Array.from(line.text.matchAll(/\S+/g), (match) => ({
    text: match[0],
    box: {
      ...line.box,
      x: line.box.x + (match.index / line.text.length) * line.box.width,
      width: (match[0].length / line.text.length) * line.box.width,
    },
  }));
}
