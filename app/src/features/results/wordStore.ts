import { useSyncExternalStore } from 'react';
import type { ApiClient } from '../../api/client';
import type { AnalysisResponse, WordMeaning } from '../../api/types';

type Mention = Pick<AnalysisResponse['mentions'][number], 'raw' | 'match'>;

/** What the service takes in one question. */
const PER_REQUEST = 8;
const MAX_LENGTH = 60;
/** With more than this the text itself was misread, and meanings of its pieces would explain nothing. */
const MAX_WORDS = 16;
const UNREAD = new Set(['unknown', 'abstain', 'ambiguous', 'semantic']);

/** Answers of this run of the app. Never written to the phone. */
const told = new Map<string, WordMeaning>();
const asking = new Set<string>();
const failed = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function changed() {
  version += 1;
  listeners.forEach((listener) => listener());
}

const spaced = (raw: string) => raw.replace(/\s+/gu, ' ').trim();
/** Amounts and signs alone name nothing; three digits or more can be the number of an additive. */
const saysSomething = (word: string) => /\p{L}{2}|(?<![\d.,])\d{3,4}(?![\d.,])/u.test(word);

/** Not in our list, or only similar to something in it. */
export const isUncertain = ({ match }: Pick<Mention, 'match'>) => UNREAD.has(match.method) || (match.method === 'fuzzy' && (match.score ?? 0) < 1);

/** The words our own list could not settle, as printed. */
export function uncertainWords(mentions: readonly Mention[]): string[] {
  return [...new Set(mentions.filter(isUncertain).map(({ raw }) => spaced(raw)))].filter(saysSomething);
}

export const meaningOf = (word: string) => told.get(word);
export const isAsking = (words: readonly string[]) => words.some((word) => asking.has(word));

/** Asks what is not known yet, the words and nothing else. Never rejects: without an answer nothing is claimed. */
export async function askWords(words: readonly string[], client: ApiClient): Promise<void> {
  const explain = client.explainWords;
  if (!explain || words.length > MAX_WORDS) return;
  // One word the service cannot take would cost the others their answer.
  const missing = words.filter((word) => word.length <= MAX_LENGTH && /\p{L}/u.test(word) && !told.has(word) && !asking.has(word) && !failed.has(word));
  if (missing.length === 0) return;
  missing.forEach((word) => asking.add(word));
  changed();
  const parts = Array.from({ length: Math.ceil(missing.length / PER_REQUEST) }, (_, index) => missing.slice(index * PER_REQUEST, (index + 1) * PER_REQUEST));
  await Promise.all(parts.map(async (part) => {
    try {
      (await explain(part)).forEach((meaning) => told.set(meaning.word, meaning));
    } catch {
      part.forEach((word) => failed.add(word));
    }
    part.forEach((word) => asking.delete(word));
    changed();
  }));
}

/** A screen opened again may ask again what failed the last time. */
export const retryWords = () => failed.clear();

export function forgetWords() {
  told.clear();
  asking.clear();
  failed.clear();
  changed();
}

export function subscribeWords(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Changes whenever a word was answered, for what is worked out from the meanings. */
export const useWordVersion = () => useSyncExternalStore(subscribeWords, () => version, () => version);
