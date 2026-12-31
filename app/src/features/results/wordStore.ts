import { useSyncExternalStore } from 'react';
import type { ApiClient } from '../../api/client';
import type { AnalysisResponse, WordMeaning } from '../../api/types';
import { getSettings } from '../../state/settings';

type Mention = Pick<AnalysisResponse['mentions'][number], 'raw' | 'match'>;

/** What the service takes in one question. */
const PER_REQUEST = 8;
const MAX_LENGTH = 60;
/** With more than this the text itself was misread, and meanings of its pieces would explain nothing. */
const MAX_WORDS = 16;
/** "function_label" is a heading of additives nobody has read: "arpa şehriye (E300)" has the same shape. */
export const UNREAD: ReadonlySet<string> = new Set(['unknown', 'abstain', 'ambiguous', 'function_label']);

/** Answers of this run of the app. Never written to the phone. */
const told = new Map<string, WordMeaning>();
const asking = new Set<string>();
const failed = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
let erased = 0;

function changed() {
  version += 1;
  listeners.forEach((listener) => listener());
}

const spaced = (raw: string) => raw.replace(/\s+/gu, ' ').trim();
const AMOUNT = /^[^\p{L}\p{N}]*\d[\d.,]*\s*(%|gr?|mg|kg|ml|cl|l|kcal|kj)?[^\p{L}\p{N}]*$/iu;
/** "1105" on a list is an additive without its E. */
const BARE_CODE = /^\W*\d{3,4}\s?[a-f]?(\s?\(?[ivx]+\)?)?\W*$/iu;

/** Not in our list, or only similar to something in it. */
export const isUncertain = ({ match }: Pick<Mention, 'match'>) => UNREAD.has(match.method) || match.method === 'semantic' || (match.method === 'fuzzy' && (match.score ?? 0) < 1);

/** Nobody has said yet what it can come from. While there is one, nothing may be called absent. */
function isOpen(mention: Mention): boolean {
  const { raw, match } = mention;
  if (BARE_CODE.test(raw)) return match.method === 'noise' || isUncertain(mention);
  if (match.method === 'noise') return false;
  if (isUncertain(mention)) return /[\p{L}\p{N}]/u.test(raw) && !AMOUNT.test(raw);
  return match.possible_sources === undefined;
}

/** The words our own list does not settle, as printed. */
export function uncertainWords(mentions: readonly Mention[]): string[] {
  return [...new Set(mentions.filter(isOpen).map(({ raw }) => spaced(raw)))];
}

export const meaningOf = (word: string) => told.get(word);
export const isAsking = (words: readonly string[]) => words.some((word) => asking.has(word));

/** Of the sixty questions a minute the service takes, products on a list may use this many; the rest is for the open one. */
const IN_BACKGROUND = 24;
let background: number[] = [];

/** For a product nobody is looking at. What does not fit now is asked when it is opened. */
export async function askInBackground(words: readonly string[], client: ApiClient): Promise<void> {
  background = background.filter((time) => time > Date.now() - 60_000);
  const requests = Math.ceil(words.filter((word) => !told.has(word)).length / PER_REQUEST);
  if (requests === 0 || background.length + requests > IN_BACKGROUND) return;
  background.push(...Array.from({ length: requests }, Date.now));
  await askWords(words, client);
}

/** Asks what is not known yet, the words and nothing else. Never rejects: without an answer nothing is claimed. */
export async function askWords(words: readonly string[], client: ApiClient): Promise<void> {
  const explain = client.explainWords;
  if (!explain || words.length > MAX_WORDS || getSettings().readUnknown === 'off') return;
  // One word the service cannot take would cost the others their answer.
  const missing = words.filter((word) => word.length <= MAX_LENGTH && /\p{L}/u.test(word) && !told.has(word) && !asking.has(word) && !failed.has(word));
  if (missing.length === 0) return;
  const before = erased;
  missing.forEach((word) => asking.add(word));
  changed();
  const parts = Array.from({ length: Math.ceil(missing.length / PER_REQUEST) }, (_, index) => missing.slice(index * PER_REQUEST, (index + 1) * PER_REQUEST));
  await Promise.all(parts.map(async (part) => {
    try {
      const meanings = await explain(part);
      if (before !== erased) return;
      meanings.forEach((meaning) => told.set(meaning.word, meaning));
    } catch {
      if (before !== erased) return;
      part.forEach((word) => failed.add(word));
    }
    part.forEach((word) => asking.delete(word));
    changed();
  }));
}

/** A screen opened again may ask again what failed the last time. */
export const retryWords = () => failed.clear();

export function forgetWords() {
  erased++;
  told.clear();
  asking.clear();
  failed.clear();
  background = [];
  changed();
}

export function subscribeWords(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Changes whenever a word was answered, for what is worked out from the meanings. */
export const useWordVersion = () => useSyncExternalStore(subscribeWords, () => version, () => version);
