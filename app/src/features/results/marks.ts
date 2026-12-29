import type { Mark } from '../../components/PhotoStage';
import type { AnalysisResponse, ConditionResult, Outcome } from '../../api/types';
import { hasTranslation, t } from '../../i18n';
import type { Box, ScannedLabel } from '../scan/types';
import { mentionName, OUTCOME_SEVERITY } from './outcomeExplanation';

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

const EDGE = 0.002;

function inside(inner: Box, outer: Box): boolean {
  return inner.x >= outer.x - EDGE && inner.y >= outer.y - EDGE
    && inner.x + inner.width <= outer.x + outer.width + EDGE && inner.y + inner.height <= outer.y + outer.height + EDGE;
}

/**
 * Every box of every word. A word inside a marked phrase gets no mark of its own, unless its result is a stronger one.
 * A note is written once, at the first mark it belongs to: "süt" three times over one label only covers the label.
 */
export function placeWords(words: readonly MarkedWord[], locate: (text: string) => Box[]): Mark[] {
  let marks: Mark[] = [];
  for (const { raw, outcome, tag } of words) {
    const boxes = locate(raw);
    const letters = raw.replace(/\s+/gu, ' ').length;
    // A phrase in several boxes may be split over two lines; a single word is whole in each.
    const whole = boxes.length === 1 || !/\s/u.test(raw);
    for (const box of boxes) {
      if (marks.some((mark) => OUTCOME_SEVERITY[mark.outcome] <= OUTCOME_SEVERITY[outcome] && inside(box, mark.box))) continue;
      const covered = marks.filter((mark) => mark.outcome === outcome && inside(mark.box, box));
      marks = marks.filter((mark) => !covered.includes(mark));
      const note = covered.find((mark) => mark.tag)?.tag ?? tag;
      marks.push({ box, outcome, tag: marks.some((mark) => mark.tag === note) ? null : note, ...(whole && { letters }) });
    }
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
