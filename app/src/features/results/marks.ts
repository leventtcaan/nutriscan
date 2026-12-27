import type { Mark } from '../../components/PhotoStage';
import type { AnalysisResponse, ConditionResult, Outcome } from '../../api/types';
import { hasTranslation, t } from '../../i18n';
import type { Box, ScannedLabel } from '../scan/types';
import { mentionName } from './outcomeExplanation';

export interface MarkedWord {
  /** As read; the place on the photo is found by it. */
  raw: string;
  /** As shown. */
  name: string;
  outcome: Outcome;
  tag: string | null;
  /** From an "içerebilir" warning, so the product may hold it, not does. */
  mayContain?: boolean;
}

/** Label words behind one result: what decided it, then what could not be recognised. */
export function resultWords(result: ConditionResult, mentions: AnalysisResponse['mentions']): MarkedWord[] {
  const byId = new Map(mentions.map((mention) => [mention.id, mention]));
  const decided = result.outcome === 'NO_ISSUE_FOUND' ? [] : result.reasons
    .filter(({ outcome }) => outcome === result.outcome)
    .flatMap(({ mention_ids }) => mention_ids ?? []);
  const ids = result.outcome === 'UNVERIFIED' ? [...decided, ...(result.unknown_mentions ?? [])] : decided;
  const key = `mark.${result.condition_id}`;
  const tag = result.outcome !== 'UNVERIFIED' && hasTranslation(key) ? t(key) : null;
  return [...new Set(ids)].flatMap((id) => {
    const mention = byId.get(id);
    const raw = mention?.raw.trim();
    const name = mention && mentionName(mention);
    return raw && name ? [{ raw, name, outcome: result.outcome, tag, mayContain: mention?.kind === 'may_contain' }] : [];
  });
}

function sameBox(a: Box, b: Box): boolean {
  return Math.abs(a.x - b.x) < 0.002 && Math.abs(a.y - b.y) < 0.002;
}

/** Every box of every word; the note goes to the first box only. A word two results share keeps the first one's mark. */
export function placeWords(words: readonly MarkedWord[], locate: (text: string) => Box[]): Mark[] {
  const marks: Mark[] = [];
  for (const { raw, outcome, tag } of words) {
    locate(raw).forEach((box, index) => {
      if (!marks.some((mark) => sameBox(mark.box, box))) marks.push({ box, outcome, tag: index === 0 ? tag : null });
    });
  }
  return marks;
}

const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase('tr-TR');

/** "gluten" must not match inside "glutensiz": both neighbours have to be something other than a letter or digit. */
export function wholePhrase(text: string, phrase: string, from = 0): number {
  const inWord = (character?: string) => character !== undefined && /[\p{L}\p{N}]/u.test(character);
  for (let start = text.indexOf(phrase, from); phrase && start >= 0; start = text.indexOf(phrase, start + 1)) {
    if (!inWord(text[start - 1]) && !inWord(text[start + phrase.length])) return start;
  }
  return -1;
}

/** Splits the text for display when there is no photo to mark. */
export function highlight(text: string, words: readonly MarkedWord[]): { text: string; outcome: Outcome | null }[] {
  // The label's line breaks go to the service; on screen a phrase must be found across them.
  const source = text.normalize('NFC').replace(/\s+/gu, ' ');
  const folded = fold(source);
  const found: { start: number; end: number; outcome: Outcome }[] = [];
  // Lower-casing can change the length of a few characters; without a one-to-one match nothing is marked.
  for (const { raw, outcome } of folded.length === source.length ? words : []) {
    const phrase = raw.normalize('NFC').replace(/\s+/gu, ' ');
    const start = wholePhrase(folded, fold(phrase));
    const end = start + phrase.length;
    if (start >= 0 && !found.some((other) => start < other.end && end > other.start)) found.push({ start, end, outcome });
  }
  found.sort((a, b) => a.start - b.start);
  const parts: { text: string; outcome: Outcome | null }[] = [];
  let position = 0;
  for (const { start, end, outcome } of found) {
    if (start > position) parts.push({ text: source.slice(position, start), outcome: null });
    parts.push({ text: source.slice(start, end), outcome });
    position = end;
  }
  if (position < source.length) parts.push({ text: source.slice(position), outcome: null });
  return parts;
}

/** Where to look when no word is marked: the ingredients block. */
export function ingredientsBoxes({ lines, ingredientsText }: ScannedLabel): Box[] {
  const text = fold(ingredientsText);
  return lines.filter((line) => line.text.trim().length > 3 && text.includes(fold(line.text.trim()))).map(({ box }) => box);
}

const rows: Record<string, RegExp> = { sugars_g: /şeker|sugar/, salt_g: /(^|\s)(tuz|salt)/, carbohydrate_g: /karbonhidrat|carbohydrate/ };

/** The row of the nutrition table a number was read from. Only used to point the photo there, never to draw a mark. */
export function nutrientRow({ lines, ingredientsText }: ScannedLabel, field: string): Box[] {
  const text = fold(ingredientsText);
  const row = lines.find((line) => rows[field]?.test(fold(line.text)) && !text.includes(fold(line.text.trim())));
  return row ? [row.box] : [];
}
