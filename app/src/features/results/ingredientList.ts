import type { AnalysisResponse, KnownProduct, Outcome } from '../../api/types';
import { displayText } from '../../i18n/displayText';
import { isRepaired, mentionName, OUTCOME_SEVERITY } from './outcomeExplanation';
import type { MarkedWord } from './marks';

type Mention = AnalysisResponse['mentions'][number];

export interface Piece {
  text: string;
  outcome: Outcome | null;
}

export interface IngredientRow extends Piece {
  /** What it is made of, as one line with its commas and brackets. */
  parts: Piece[];
}

export interface IngredientList {
  rows: IngredientRow[];
  /** From an "içerebilir" warning. */
  traces: Piece[];
  /** Pieces of the text the service could not recognise: misread words, but also sentences that are no ingredient. */
  unread: string[];
  /** What decided a result but stands outside the list of a record. */
  elsewhere: string[];
}

interface Question {
  /** The text that was analysed. */
  text: string;
  mentions: readonly Mention[];
  words: readonly MarkedWord[];
  record?: Pick<KnownProduct, 'ingredients_text' | 'shown_text' | 'pack_statements'> | null;
  /** What a word outside our list is, when its meaning is known. */
  kindOf?: (raw: string) => 'ingredient' | 'other' | null;
}

const LONGEST_NAME = 40;
const LONGEST_UNREAD = 60;
/** The heading of the warning, read as if it were an ingredient. */
const HEADING = /l+[ea]r[jg]en/u;
const UNREAD: readonly string[] = ['unknown', 'ambiguous', 'abstain'];

const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
const bare = (text: string) => lower(text.normalize('NFC')).replace(/[^\p{L}\p{N}]/gu, '');
const clean = (text: string) => text.normalize('NFC').replace(/\s+/gu, ' ').replace(/^[^\p{L}\p{N}%]+|[^\p{L}\p{N}%)]+$/gu, '');

function sentence(text: string): string {
  const calm = /\p{Ll}|\d/u.test(text) ? text : lower(text);
  return calm.charAt(0).toLocaleUpperCase('tr-TR') + calm.slice(1);
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The right spelling of a misread word. "hindi" recognised by "piliç" is no misspelling: there the label's word stays. */
function nameOf(mention: Mention): string | null {
  const raw = clean(mention.raw);
  if (!isRepaired(mention)) return displayText(raw);
  const known = mentionName(mention);
  const words = known?.split(/\s+/u) ?? [];
  const read = raw.split(/\s+/u).map(bare);
  const misspelt = words.every((word) => read.some((other) => distance(bare(word), other) <= Math.max(1, Math.floor(word.length / 3))));
  return known && misspelt ? known : displayText(raw);
}

/** With a bracket lost, everything after it would look like a part of the ingredient before it. */
function bracketsMatch(text: string): boolean {
  let depth = 0;
  for (const character of text) {
    if ('(['.includes(character)) depth += 1;
    if (')]'.includes(character)) depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}

const weight = (outcome: Outcome | null) => (outcome ? OUTCOME_SEVERITY[outcome] : Infinity);
/** One ingredient can be marked more than once; what is shown is never milder than the strongest mark. */
const strongest = (outcomes: readonly (Outcome | null)[]) => [...outcomes].sort((a, b) => weight(a) - weight(b))[0] ?? null;
const byMark = (a: { outcome: Outcome | null }, b: { outcome: Outcome | null }) => weight(a.outcome) - weight(b.outcome) || 0;

function once<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(key(item)) && seen.add(key(item)));
}

/** The text as a list, from the same pieces the rules looked at. It orders and names; it never decides. */
export function ingredientList({ text, mentions, words, record, kindOf = () => null }: Question): IngredientList {
  // Several results can stand on one word; the strongest one marks it.
  const decided = new Map([...words].filter(({ outcome }) => outcome !== 'UNVERIFIED')
    .sort((a, b) => OUTCOME_SEVERITY[b.outcome] - OUTCOME_SEVERITY[a.outcome])
    .map((word) => [`${Boolean(word.mayContain)} ${word.raw.trim()}`, word]));
  const markOf = ({ raw, kind }: Mention) => decided.get(`${kind === 'may_contain'} ${raw.trim()}`);
  const piece = (mention: Mention, name: string): Piece => ({ text: name, outcome: markOf(mention)?.outcome ?? null });

  // With a record the product's name and the warnings on the pack were analysed too; they are not on the list.
  const own = record?.shown_text ?? record?.ingredients_text;
  const list = own ? bare(own) : null;
  const statements = (record?.pack_statements ?? []).map(bare).join(' ');
  const elsewhere: string[] = [];
  const kept = mentions.filter((mention) => {
    if (mention.match.method === 'noise') return false;
    if (list === null) return true;
    const word = bare(mention.raw);
    if (list.includes(word)) return true;
    const mark = markOf(mention);
    const stated = statements.includes(word);
    if (mark && !stated) elsewhere.push(mark.name);
    return stated && (Boolean(mark) || mention.kind === 'may_contain');
  });

  const nested = bracketsMatch(own ?? text);
  const ids = new Set(kept.map(({ id }) => id));
  const children = new Map<string, Mention[]>();
  const top: Mention[] = [];
  for (const mention of kept.filter(({ kind }) => kind === 'ingredient')) {
    if (nested && mention.parent_id && ids.has(mention.parent_id)) children.set(mention.parent_id, [...(children.get(mention.parent_id) ?? []), mention]);
    else top.push(mention);
  }

  const unread: string[] = [];
  const recognised = ({ match, raw }: Mention) => !UNREAD.includes(match.method) || kindOf(raw) === 'ingredient';
  const setAside = ({ raw }: Mention) => {
    if (kindOf(raw) === 'other') return;
    const said = displayText(clean(raw));
    if (said && /\p{L}{3}/u.test(said)) unread.push(said.length > LONGEST_UNREAD ? `${said.slice(0, LONGEST_UNREAD).trimEnd()}…` : said);
  };

  function partsOf(mention: Mention): Piece[] {
    const named = (children.get(mention.id) ?? []).flatMap((child) => {
      const name = recognised(child) ? nameOf(child) : null;
      const own = partsOf(child);
      if (name) return [{ name, pieces: [piece(child, name), ...(own.length > 0 ? [plain(' ('), ...own, plain(')')] : [])] }];
      setAside(child);
      return own.length > 0 ? [{ name: own.map((each) => each.text).join(''), pieces: own }] : [];
    });
    // Of two with one name the marked one stays, at the place of the first.
    const best = new Map<string, (typeof named)[number]>();
    for (const each of named) {
      const before = best.get(lower(each.name));
      const mark = (one: typeof each) => weight(strongest(one.pieces.map(({ outcome }) => outcome)));
      if (!before || mark(each) < mark(before)) best.set(lower(each.name), each);
    }
    return [...best.values()].flatMap(({ pieces }, index) => (index > 0 ? [plain(', '), ...pieces] : pieces));
  }

  function rowsOf(mention: Mention): IngredientRow[] {
    const name = nameOf(mention);
    if (recognised(mention)) return name ? [row(piece(mention, sentence(name)), partsOf(mention))] : [];
    // "Kakaolu Krema %85" is in no dictionary, yet it says what the rows under it belong to.
    if (name && name.length <= LONGEST_NAME && !HEADING.test(bare(name)) && !/\n/u.test(mention.raw.trim()) && /^\p{L}/u.test(mention.raw.trim())) {
      const parts = partsOf(mention);
      if (parts.length > 0) return [row(piece(mention, sentence(name)), parts)];
      setAside(mention);
      return [];
    }
    setAside(mention);
    return (children.get(mention.id) ?? []).flatMap(rowsOf);
  }

  const rows = top.flatMap(rowsOf);
  const traces = kept.filter(({ kind }) => kind === 'may_contain').flatMap((mention) => {
    const name = recognised(mention) ? nameOf(mention) : null;
    if (!name) setAside(mention);
    return name ? [piece(mention, name)] : [];
  });
  return {
    rows: merge(rows),
    traces: once([...traces].sort(byMark), (trace) => lower(trace.text)),
    unread: once(unread, lower),
    elsewhere: once(elsewhere, lower),
  };
}

const plain = (text: string): Piece => ({ text, outcome: null });

function row(head: Piece, parts: Piece[]): IngredientRow {
  return { ...head, outcome: strongest([head, ...parts].map(({ outcome }) => outcome)), parts };
}

/** The same ingredient named twice, as on a label in two languages: one row, the one with the stronger mark. */
function merge(rows: readonly IngredientRow[]): IngredientRow[] {
  const byName = new Map<string, IngredientRow>();
  for (const each of rows) {
    const key = lower(each.text) + (each.parts.length > 0 ? `|${lower(each.parts.map(({ text }) => text).join(''))}` : '');
    const before = byName.get(key);
    byName.set(key, before && weight(before.outcome) <= weight(each.outcome) ? before : each);
  }
  return [...byName.values()];
}
