import type { RawLine } from '../../../modules/label-ocr';
import { fold } from './fold';
import { median, middleX, middleY, right } from './geometry';
import type { Box, LabelNutrient, ScannedLabel } from './types';

const LABELS: [LabelNutrient, RegExp][] = [
  ['carbohydrate_g', /karb\p{L}{0,3}h\p{L}{0,2}d?r/u],
  ['sugars_g', /[sş]eker|sekar|sugars/],
  ['salt_g', /\btuz\b|\bsalt\b/],
  // "Yağ / Doymuş yağ (g) 12 / 3" names both before the first number, so neither pattern takes such a row.
  ['fat_g', /(?<![\p{L}/]\s*)(?:toplam yag|yag|fat)\b(?!\s*asit)(?!\D*(?:doymu|satur|trans))/u],
  ['saturated_fat_g', /(?<!(?:yag|fat)\b[^\d\p{L}]*)(?:\bdoymu\p{L}\b|\bsaturate[sd]\b)/u],
];
const PER_100 = /\b100\s*(g|gr|ml)\b/;
/** The header names another amount next to 100 g, so a row holds a number for each and we cannot tell which is which. */
const OTHER_AMOUNT = /porsiyon|serving|(?<!\d)(?!100\b)\d{1,3}\s*(?:g|gr|ml)\b/;
const NUMBER = /(?<![\d.,%])(\d{1,3}(?:[.,]\d{1,2})?)(?![\d.,%])/;

interface Cell {
  value: string;
  box: Box;
}

/** A name that wraps: the "yağ" on the next line belongs to it and is not the total fat. */
const OPEN_NAME = /(?:\bdoymu\p{L}|\bdoymami\p{L}|\btrans|\bsaturated)\W*$/u;

/** Sugar, salt, carbohydrate and fat per 100 g or ml. A number we are not sure about is left out; the user can type it. */
export function readNutrition(lines: RawLine[]): Pick<ScannedLabel, 'nutrition' | 'basis'> {
  const headers = lines.flatMap((line) => {
    const text = fold(line.text);
    const match = PER_100.exec(text);
    return match && !/\bnet\b/.test(text) ? [{ line, unit: match[1] }] : [];
  });
  if (!headers.length) return { nutrition: {}, basis: 'per_100g' };

  // A short line is the title of a column; in a long one the numbers follow in the running text.
  const title = headers.find(({ line }) => line.text.length < 16);
  const basis = (title ?? headers[0]).unit === 'ml' ? 'per_100ml' : 'per_100g';
  const mixed = !title && headers.some(({ line }) => OTHER_AMOUNT.test(fold(line.text)));
  const slope = tilt(lines);
  const cells = lines.flatMap(numberCell);
  const nutrition: ScannedLabel['nutrition'] = {};
  for (const [nutrient, name] of LABELS) {
    for (const [index, line] of lines.entries()) {
      const at = name.exec(fold(line.text));
      if (!at || (nutrient === 'fat_g' && index > 0 && OPEN_NAME.test(fold(lines[index - 1].text)))) continue;
      const value = inlineValue(line, at.index, title?.line.box, mixed) ?? (title ? cellValue(line, cells, title.line.box, slope) : null);
      if (value) {
        nutrition[nutrient] = value;
        break;
      }
    }
  }
  for (const [part, whole] of [['sugars_g', 'carbohydrate_g'], ['saturated_fat_g', 'fat_g']] as const) {
    const [less, more] = [nutrition[part], nutrition[whole]];
    if (less && more && toNumber(less) > toNumber(more)) {
      delete nutrition[part];
      delete nutrition[whole];
    }
  }
  return { nutrition, basis };
}

const toNumber = (text: string) => Number(text.replace(',', '.'));

function accept(text: string): string | null {
  return toNumber(text) <= 100 ? text.replace('.', ',') : null;
}

/**
 * "Şekerler (g) 6,0" or "Şekerler 36 g". The unit in parentheses is dropped first: "(g)" is often read as "(0)". When the
 * table has a 100 g column, the number must stand in it; "<0,5" is a limit and not a number.
 */
function inlineValue(line: RawLine, from: number, column: Box | undefined, mixed: boolean): string | null {
  const text = line.text.slice(from).replace(/\([^)]{0,3}\)/g, ' ');
  const lead = /^[^\d]{0,40}/.exec(text)?.[0] ?? '';
  const number = NUMBER.exec(text.slice(lead.length));
  if (number?.index !== 0 || /[<≤]\s*$/.test(lead)) return null;
  if (mixed && NUMBER.test(text.slice(lead.length + number[0].length))) return null;
  if (!column) return accept(number[1]);
  const inColumn = line.words.filter((word) => word.box.x > line.box.x && inside(word.box, column))
    .flatMap((word) => NUMBER.exec(word.text)?.index === 0 ? [NUMBER.exec(word.text)![1]] : []);
  return inColumn.length === 1 ? accept(inColumn[0]) : null;
}

const inside = (box: Box, column: Box) => Math.abs(middleX(box) - middleX(column)) < Math.max(column.width, 0.08);

function numberCell(line: RawLine): Cell[] {
  const text = line.text.trim();
  const number = NUMBER.exec(text);
  return number?.index === 0 && /^[\d.,]+\s*(?:g|gr|9|0)?$/i.test(text) ? [{ value: number[1], box: line.box }] : [];
}

/** How much a row sinks per unit of width: photos are rarely straight and table rows are close together. */
function tilt(lines: RawLine[]): number {
  return median(lines.filter((line) => line.words.length > 2 && line.box.width > 0.3).map((line) => {
    const [first, last] = [line.words[0].box, line.words[line.words.length - 1].box];
    return (middleY(last) - middleY(first)) / (middleX(last) - middleX(first));
  }));
}

function cellValue(label: RawLine, cells: Cell[], header: Box, slope: number): string | null {
  const last = label.words[label.words.length - 1].box;
  const row = cells
    .filter((cell) => cell.box.x > label.box.x + label.box.width / 2)
    .map((cell) => ({ ...cell, off: Math.abs(middleY(cell.box) - middleY(last) - slope * (middleX(cell.box) - middleX(last))) }))
    .filter((cell) => cell.off < 0.8 * Math.min(cell.box.height, last.height));
  const column = row.filter((cell) => inside(cell.box, header));
  const best = column.sort((a, b) => a.off - b.off)[0];
  return best && right(best.box) > right(last) ? accept(best.value) : null;
}
