import type { RawLine, RawReading } from '../../../modules/label-ocr';
import { fold, mistakes } from './fold';
import { bottom, median, middleY, right, union } from './geometry';
import { readNutrition } from './nutrition';
import type { ScanResult } from './types';

/**
 * Turns the lines on a photo into the ingredients text. One rule decides every doubt: text that should not be there costs
 * the user a correction, text that is missing can hide an allergen. So we cut only at markers we know, and keep the rest.
 */
export function parseReading(
  raw: Pick<RawReading, 'width' | 'height' | 'lines' | 'unread' | 'unreadDetectionAvailable'>, photoUri: string,
): ScanResult {
  const letters = sum(raw.lines.map((line) => line.text.length));
  if (letters === 0 || sum(raw.lines.map((line) => line.text.length * line.confidence)) / letters < 0.35) {
    return { kind: 'unreadable' };
  }

  const heading = findHeading(raw.lines, 0);
  const start = heading ?? findForeignHeading(raw.lines);
  if (!start) return { kind: 'no_ingredients', text: largest(raw.lines), print: letters };

  const block = heading ? collect(raw.lines, heading) : keepAll(raw.lines);
  if (!/\p{L}{2}/u.test(block.text)) return { kind: 'unreadable' };
  const nutrition = readNutrition(raw.lines.filter((line) => !block.lines.has(line)));
  const inside = raw.lines.filter((line) => block.lines.has(line)).map((line) => ({ ...line, inIngredients: true }));
  const first = raw.lines.findIndex((line) => block.lines.has(line));
  const outside = (line: RawLine) => !block.lines.has(line);

  return {
    kind: 'label',
    label: {
      photo: { uri: photoUri, width: raw.width, height: raw.height },
      lines: [...raw.lines.slice(0, first).filter(outside), ...inside, ...raw.lines.slice(first).filter(outside)],
      ingredientsText: `İçindekiler: ${block.text}`,
      ...nutrition,
      complete: raw.unreadDetectionAvailable !== false && heading !== null && block.complete && nothingMissed(inside, raw.unread),
    },
  };
}

const FRONT_LINES = 12;

/** The name of a product is among the largest words on its front; the small print is nobody's business but the user's. */
function largest(lines: RawLine[]): string {
  return lines.filter(({ text }) => /\p{L}{2}/u.test(text)).sort((a, b) => b.box.height - a.box.height).slice(0, FRONT_LINES)
    .map(({ text }) => text).join('\n');
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

// ---- Headings ----

interface Position {
  line: number;
  /** Where the heading itself starts. */
  start: number;
  /** Where the text after the heading starts. */
  after: number;
}

function* tokens(text: string): Generator<{ word: string; start: number; end: number }> {
  for (const match of fold(text).matchAll(/[\p{L}]+/gu)) {
    yield { word: match[0], start: match.index, end: match.index + match[0].length };
  }
}

const FOREIGN_HEADINGS = ['ingredients', 'ingredientes', 'ingredienti', 'zutaten', 'terkibi', 'tarkibi', 'osszetevok', 'состав', 'składniki'];

/** `slack`: misread letters allowed. Few when it would cut the block, more when it only tells us which side this is. */
function isForeignHeading(word: string, next: string, slack = 3): boolean {
  return FOREIGN_HEADINGS.some((known) =>
    word === known || (/^\s*:/.test(next) && word.length > 5 && mistakes(word, known) <= Math.floor((known.length * slack) / 10)));
}

function findHeading(lines: RawLine[], fromLine: number, fromChar = 0): Position | null {
  for (let i = fromLine; i < lines.length; i++) {
    const { text } = lines[i];
    for (const { word, end, start } of tokens(text)) {
      if (i === fromLine && start < fromChar) continue;
      const wrong = Math.abs(word.length - 11) <= 3 ? mistakes(word, 'icindekiler') : 99;
      const colon = /^\s*[:;.]/.test(text.slice(end)) || end === text.length;
      if (wrong <= 2 || (wrong <= 3 && colon)) {
        // "İçindekiler / Ingredients:" is one heading in two languages.
        const rest = /^\s*[/|]\s*\p{L}+/u.exec(text.slice(end));
        const next = end + (rest ? rest[0].length : 0);
        return { line: i, start, after: next + (/^[\s:;.]*/.exec(text.slice(next))?.[0].length ?? 0) };
      }
    }
  }
  return null;
}

function findForeignHeading(lines: RawLine[]): Position | null {
  for (let i = 0; i < lines.length; i++) {
    for (const { word, start, end } of tokens(lines[i].text)) {
      if (isForeignHeading(word, lines[i].text.slice(end), 4)) return { line: i, start, after: end };
    }
  }
  return null;
}

// ---- Where the block ends ----

const END_MARKERS = new RegExp([
  'enerji ve besin', 'besin (?:ogeleri|deger|dagilim)', '^enerji\\b', '^\\W*100\\s*(?:g|gr|ml)(?:\\s*icin)?\\W*$', 'energy and', 'nutrition',
  'muhafaza', 'saklama kosul', 'serin ve (?:kuru|rutubetsiz)', 'kuru ve serin', 'dogrudan gunes', 'gunes isigi',
  'tavsiye edilen tuketim', 'son tuketim', 'parti no', 'net miktar', 'isletme kayit', 'uretim yeri', 'uretici firma', 'mensei',
].join('|'));

/** Index of the first character that no longer belongs to the ingredients, or null. */
function findEnd(text: string): number | null {
  const ends: number[] = [];
  const marker = END_MARKERS.exec(fold(text));
  if (marker) ends.push(marker.index);
  for (const { word, start, end } of tokens(text)) {
    if (isForeignHeading(word, text.slice(end))) {
      // Take a language code such as "GB-" or "EN " along.
      ends.push(start - (/(?:^|\s)\p{Lu}{2}\s*[-–:]?\s*$/u.exec(text.slice(0, start))?.[0].trimStart().length ?? 0));
      break;
    }
  }
  const cyrillic = text.search(/[\u0400-\u04FF]{3}/);
  if (cyrillic >= 0) ends.push(cyrillic);
  return ends.length ? Math.min(...ends) : null;
}

// ---- Statements that must survive ----

const STATEMENT = /eser miktar|glutensiz|gluten free|laktozsuz|gluten icermez|laktoz icermez|alerjen|bulunabilir/;

function isStatement(sentence: string): boolean {
  const words = [...tokens(sentence)].map((token) => token.word);
  if (STATEMENT.test(fold(sentence))) return true;
  return words.length > 1 && words.some((word) =>
    word === 'icerir' || (word.length === 6 && mistakes(word, 'icerir') === 1 && word !== 'icerik')
    || (word.length > 7 && mistakes(word, 'icerebilir') <= 2));
}

/** Sentences with "içerir", "içerebilir", "glutensiz"… from text outside the block. A sentence may run over a few lines. */
function statementsIn(pieces: { text: string; line: RawLine }[]): { text: string; lines: RawLine[] }[] {
  const found: { text: string; lines: RawLine[] }[] = [];
  let open: { text: string; line: RawLine }[] = [];
  const close = () => {
    const text = join(open.map((part) => part.text)).trim();
    // The verb can stand at most a few lines after the start of its list; older text is something else.
    if (isStatement(text)) found.push({ text, lines: open.map((part) => part.line) });
    open = [];
  };
  for (const { text, line } of pieces) {
    for (const part of text.split(/(?<=[.!])\s+(?=\S)/)) {
      open = [...open.slice(-3), { text: part, line }];
      // "Eser miktarda süt, yumurta" is still waiting for its verb on the next line.
      if (/[.!]$/.test(part) || (isStatement(part) && !/(?:eser miktar|alerjen)(?!.*(?:icer|bulun))/.test(fold(part)))) close();
    }
  }
  close();
  return found;
}

// ---- The block ----

interface Block {
  text: string;
  lines: Set<RawLine>;
  complete: boolean;
}

/** A table cell ("Yağ (g)", "3,8 g"), as opposed to a piece of the list ("Yağsız Süt Tozu,", "Tuz, Süt"). */
const NUTRITION_CELL =
  /^(?!.*,(?!\d))(?:.*\(g|[^\p{L}]*(?:(?:ener|doym|trans|karb)\p{L}*|seker\p{L}{0,4}|yag|lif|protein|tuz|\p{L}{0,3})[^\p{L}]*$)/u;

function collect(lines: RawLine[], heading: Position): Block {
  const used = new Set<RawLine>();
  const parts: string[] = [];
  const loose: { text: string; line: RawLine }[] = lines.slice(0, heading.line).map((line) => ({ text: line.text, line }));
  loose.push({ text: lines[heading.line].text.slice(0, heading.start), line: lines[heading.line] });
  let complete = true;
  let position: Position | null = heading;

  while (position) {
    const { line: first, after } = position;
    const column = columnOf(lines, first, after);
    let next = lines.length;
    let resume = 0;
    const block: string[] = [];
    for (let i = first; i < lines.length; i++) {
      const line = lines[i];
      const offset = i === first ? after : 0;
      if (i !== first && !inColumn(line, column)) {
        loose.push({ text: line.text, line });
        // Something other than a neighbouring nutrition table was left out: say so instead of losing it silently.
        if (!NUTRITION_CELL.test(fold(line.text))) complete = false;
        continue;
      }
      const text = line.text.slice(offset);
      const end = findEnd(text);
      const kept = end === null ? text : text.slice(0, end);
      if (kept.trim()) block.push(kept.trim());
      if (kept.trim() || i === first) used.add(line);
      if (end !== null) {
        next = i;
        resume = offset + end;
        break;
      }
    }
    const text = join(block);
    if (unfinished(text)) complete = false;
    parts.push(text);
    position = next < lines.length ? findHeading(lines, next, resume) : null;
    const until = position?.line ?? lines.length;
    for (let i = next; i < until; i++) {
      loose.push({ text: i === next ? lines[i].text.slice(resume) : lines[i].text, line: lines[i] });
    }
  }

  let text = parts.reduce(sentence, '');
  for (const statement of statementsIn(loose)) {
    if (fold(text).includes(fold(statement.text))) continue;
    if (unfinished(statement.text)) complete = false;
    text = sentence(text, statement.text);
    statement.lines.forEach((line) => used.add(line));
  }
  return { text, lines: used, complete };
}

function unfinished(text: string): boolean {
  if (/(?:[,;:]|\p{L}\p{Pd})$/u.test(text) || /(?:^|[^\p{L}\p{M}\p{N}])(?:ve|veya|yahut)$/iu.test(text)) return true;
  let open = 0;
  for (const bracket of text.match(/[()]/g) ?? []) {
    open = bracket === '(' ? open + 1 : Math.max(0, open - 1);
  }
  return open > 0;
}

/** No Turkish heading could be read, but another language shows this is the right side: keep everything but the table. */
function keepAll(lines: RawLine[]): Block {
  const end = lines.findIndex((line) => /besin|nutriti/.test(fold(line.text)));
  const kept = end > 0 ? lines.slice(0, end) : lines;
  return { text: join(kept.map((line) => line.text)), lines: new Set(kept), complete: false };
}

type Range = [number, number];

/** Horizontal extent of the block, grown line by line, so that a table printed beside it stays out. */
function columnOf(lines: RawLine[], first: number, after: number): Range {
  let range: Range = [lines[first].box.x, right(lines[first].box)];
  // A heading alone on its line says nothing about the width of the text under it.
  if (lines[first].text.slice(after).trim().length < 3) {
    const next = lines[first + 1];
    if (next) range = [Math.min(range[0], next.box.x), Math.max(range[1], right(next.box))];
  }
  for (let grown = true; grown;) {
    grown = false;
    for (const line of lines.slice(first + 1)) {
      if (inColumn(line, range)) {
        const wider: Range = [Math.min(range[0], line.box.x), Math.max(range[1], right(line.box))];
        if (wider[0] < range[0] || wider[1] > range[1]) {
          range = wider;
          grown = true;
        }
      }
      if (findEnd(line.text) !== null) break;
    }
  }
  return range;
}

function inColumn(line: RawLine, [from, to]: Range): boolean {
  return Math.min(to, right(line.box)) - Math.max(from, line.box.x) >= Math.min(line.box.width, to - from) / 2;
}

/** Lines stay lines: the service uses the breaks to repair words and commas lost at the end of a line. */
const join = (texts: string[]) => texts.filter(Boolean).join('\n');

function sentence(all: string, text: string): string {
  if (!all || !text) return all || text;
  return `${all}${/[.!]$/.test(all) ? '' : '.'}\n${text}`;
}

// ---- Was anything missed? ----

function nothingMissed(block: RawLine[], unread: RawReading['unread']): boolean {
  if (block.some((line) => line.confidence < 0.4 || line.box.x < 0.005 || right(line.box) > 0.995)) return false;

  const words = block.flatMap((line) => line.words);
  const height = median(words.map((word) => word.box.height));
  const area = union(block.map((line) => line.box));
  const near = unread.some((region) =>
    region.height > height * 0.5 && region.width > height
    && region.y < bottom(area) + 2 * height && bottom(region) > area.y - 2 * height
    && region.x < right(area) && right(region) > area.x);
  if (near) return false;

  // The next line may be outside the photo.
  if (area.y < 0.005 || bottom(area) > 1 - height) return false;

  // A line that neither pass saw leaves a hole between its neighbours.
  const rows = block.map((line) => middleY(line.box)).sort((a, b) => a - b);
  const steps = rows.slice(1).map((y, i) => y - rows[i]).filter((step) => step > height * 0.5);
  return steps.length < 3 || Math.max(...steps) <= 2.2 * median(steps);
}
