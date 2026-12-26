import type { RawLine } from '../../../modules/label-ocr';
import { fold } from './fold';
import { median, middleX, middleY, right } from './geometry';
import type { Box, LabelNutrient, ScannedLabel } from './types';

const LABELS: [LabelNutrient, RegExp][] = [
  ['carbohydrate_g', /karb\p{L}{0,3}h\p{L}{0,2}d?r/u],
  ['sugars_g', /[sş]eker|sekar|sugars/],
  ['salt_g', /\btuz\b|\bsalt\b/],
];
const PER_100 = /\b100\s*(g|gr|ml)\b/;
const NUMBER = /(?<![\d.,%])(\d{1,3}(?:[.,]\d{1,2})?)(?![\d.,%])/;

interface Cell {
  value: string;
  box: Box;
}

/** Sugar, salt and carbohydrate per 100 g or ml. A number we are not sure about is left out; the user can type it. */
export function readNutrition(lines: RawLine[]): Pick<ScannedLabel, 'nutrition' | 'basis'> {
  const headers = lines.flatMap((line) => {
    const match = PER_100.exec(fold(line.text));
    return match ? [{ line, unit: match[1] }] : [];
  });
  const basis = headers.some(({ unit }) => unit === 'ml') ? 'per_100ml' : 'per_100g';
  if (!headers.length) return { nutrition: {}, basis };

  const header = headers.find(({ line }) => line.text.length < 16) ?? headers[0];
  const slope = tilt(lines);
  const cells = lines.flatMap(numberCell);
  const nutrition: ScannedLabel['nutrition'] = {};
  for (const [nutrient, name] of LABELS) {
    for (const line of lines) {
      const at = name.exec(fold(line.text));
      if (!at) continue;
      const value = inlineValue(line.text.slice(at.index)) ?? cellValue(line, cells, header.line.box, slope);
      if (value) {
        nutrition[nutrient] = value;
        break;
      }
    }
  }
  const { sugars_g: sugars, carbohydrate_g: carbohydrate } = nutrition;
  if (sugars && carbohydrate && toNumber(sugars) > toNumber(carbohydrate)) {
    delete nutrition.sugars_g;
    delete nutrition.carbohydrate_g;
  }
  return { nutrition, basis };
}

const toNumber = (text: string) => Number(text.replace(',', '.'));

function accept(text: string): string | null {
  return toNumber(text) <= 100 ? text.replace('.', ',') : null;
}

/** "Şekerler (g) 6,0" or "Şekerler 36 g". The unit in parentheses is dropped first: "(g)" is often read as "(0)". */
function inlineValue(text: string): string | null {
  const match = /^[^\d]{0,40}/.exec(text.replace(/\([^)]{0,3}\)/g, ' '));
  const rest = text.replace(/\([^)]{0,3}\)/g, ' ').slice(match?.[0].length ?? 0);
  const number = NUMBER.exec(rest);
  return number?.index === 0 ? accept(number[1]) : null;
}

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
  const column = row.filter((cell) => Math.abs(middleX(cell.box) - middleX(header)) < Math.max(header.width, 0.08));
  const best = column.sort((a, b) => a.off - b.off)[0];
  return best && right(best.box) > right(last) ? accept(best.value) : null;
}
