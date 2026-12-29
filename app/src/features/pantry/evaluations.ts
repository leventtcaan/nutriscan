import { useSyncExternalStore } from 'react';
import type { ApiClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import { MAX_CONDITIONS } from '../../api/http';
import type { AnalysisResponse, ConditionResult, Outcome } from '../../api/types';
import type { Person } from '../../state/people';
import { type CitedWord, citedWords } from '../notebook/notebookModel';
import { type MarkedWord, resultWords } from '../results/marks';
import { OUTCOME_SEVERITY, type ReadFrom, shortReason, withUnreadLines } from '../results/outcomeExplanation';
import { type OpenAnswer, worstOpen } from '../results/openAnswer';
import { askInBackground, subscribeWords, uncertainWords } from '../results/wordStore';
import { limitNote } from '../results/resultsModel';
import { buildAnalysisRequest, nutrientLabel } from '../review/reviewModel';
import type { Product } from './pantryStore';

type Outcomes = Readonly<Record<string, Outcome>>;
/** The label's pieces and which of them decided a result, for the list of ingredients. */
export interface ReadLabel {
  mentions: AnalysisResponse['mentions'];
  words: MarkedWord[];
}
export type Evaluations = ReadonlyMap<string, { key: string; outcomes: Outcomes; words: CitedWord[]; label: ReadLabel; results: readonly ConditionResult[]; reasons: Readonly<Record<string, { reason: string; amount: boolean }>>; disclaimer: string }>;

/** The service takes 60 requests a minute; half stays free for what the user actually asks. */
const PER_MINUTE = 30;
const PAUSE_AFTER_ERROR = 30_000;

export function outcomesOf(results: readonly ConditionResult[]): Outcomes {
  return Object.fromEntries(results.map(({ condition_id, outcome }) => [condition_id, outcome]));
}

/** The most serious outcome among a person's conditions; null while one of them has no answer. */
export function worstFor({ conditions }: Pick<Person, 'conditions'>, outcomes?: Outcomes): Outcome | null {
  if (!outcomes || conditions.length === 0 || conditions.some((id) => !outcomes[id])) return null;
  return conditions.map((id) => outcomes[id]).reduce((worst, next) => (OUTCOME_SEVERITY[next] < OUTCOME_SEVERITY[worst] ? next : worst));
}

/** Who has the strongest warning; null when nobody has one stronger than the person already shown. */
export function warnedMost(people: readonly Person[], outcomes: Outcomes, shownId: string | null): Person | null {
  const severity = (person: Person | undefined) => {
    const found = (person?.conditions ?? []).map((id) => outcomes[id]).filter((outcome) => outcome === 'NOT_SUITABLE' || outcome === 'CAUTION');
    return Math.min(...found.map((outcome) => OUTCOME_SEVERITY[outcome]));
  };
  const most = [...people].sort((a, b) => (severity(a) < severity(b) ? -1 : severity(a) > severity(b) ? 1 : 0)).at(0);
  return most && severity(most) < severity(people.find(({ id }) => id === shownId)) ? most : null;
}

/** A product to ask about, with what its text came from: that is part of why a result stays open. */
export type Asked = Product & { from?: ReadFrom };

const keyOf = ({ ingredientsText, basis, nutrition, complete }: Product, conditions: readonly string[]) => (
  JSON.stringify([ingredientsText, basis, nutrition, complete, conditions])
);

interface Job {
  product: Asked;
  conditions: readonly string[];
  client: ApiClient;
}

/** The service or the way to it is down, as opposed to this one product being refused. */
function isTemporary(error: unknown): boolean {
  return error instanceof ApiError && (error.kind === 'network' || error.kind === 'timeout'
    || error.status === 429 || (error.status !== undefined && error.status >= 500));
}

/** Answers for the badges on the shelf. Memory only: a stored answer would outlive the rules and conditions it came from. */
export function createEvaluator({ now = Date.now, wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); }) } = {}) {
  let known: Evaluations = new Map();
  let queue = new Map<string, Job>();
  let running = false;
  let paused = false;
  let current: Job | null = null;
  const failed = new Map<string, string>();
  // Raised by `forget`, so an answer still on its way belongs to nothing any more.
  let generation = 0;
  let wake = () => {};
  let sent: number[] = [];
  const listeners = new Set<() => void>();

  function publish(next: Evaluations = new Map(known)) {
    known = next;
    listeners.forEach((listener) => listener());
  }

  function learn(product: Asked, conditions: readonly string[], answer: AnalysisResponse) {
    const { results } = product.complete ? answer : withUnreadLines(answer, product.from);
    failed.delete(product.id);
    publish(new Map(known).set(product.id, {
      key: keyOf(product, conditions), outcomes: outcomesOf(results), results, words: citedWords({ ...answer, results }),
      label: { mentions: answer.mentions, words: results.flatMap((result) => resultWords(result, answer.mentions)) },
      reasons: Object.fromEntries(results.map((result) => [
        result.condition_id,
        { reason: shortReason(result, answer.mentions, (field) => nutrientLabel(field, true)), amount: limitNote(result) !== null },
      ])), disclaimer: answer.disclaimer ?? '',
    }));
  }

  async function run() {
    running = true;
    while (queue.size > 0) {
      sent = sent.filter((time) => time > now() - 60_000);
      if (sent.length >= PER_MINUTE) {
        await wait(sent[0] + 60_000 - now() + 1);
        continue;
      }
      const [id, job] = queue.entries().next().value!;
      const { product, conditions, client } = job;
      const started = generation;
      queue.delete(id);
      current = job;
      sent.push(...Array.from({ length: Math.ceil(conditions.length / MAX_CONDITIONS) }, now));
      try {
        const answer = await client.createAnalysis(buildAnalysisRequest(product, conditions));
        current = null;
        if (started !== generation) continue;
        learn(product, conditions, answer);
        if (answer.results.some(({ outcome }) => outcome === 'UNVERIFIED')) void askInBackground(uncertainWords(answer.mentions), client);
      } catch (error) {
        current = null;
        if (started !== generation) continue;
        if (!isTemporary(error)) {
          failed.set(id, keyOf(product, conditions));
          publish();
          continue;
        }
        if (!queue.has(id)) queue = new Map([[id, job], ...queue]);
        paused = true;
        publish();
        await Promise.race([wait(PAUSE_AFTER_ERROR), new Promise<void>((done) => { wake = done; })]);
        paused = false;
        publish();
      }
    }
    running = false;
  }

  // What a word means can turn "Eksik okundu" into "Listede yok" on a shelf that is already drawn.
  subscribeWords(() => { if (known.size > 0) publish(); });

  return {
    get: () => known,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Asks for products that have no answer for exactly this text and these conditions. */
    want(products: readonly Asked[], conditions: readonly string[], client: ApiClient) {
      if (conditions.length === 0) return;
      const missing = products.filter((product) => {
        const key = keyOf(product, conditions);
        return known.get(product.id)?.key !== key
          && (current?.product.id !== product.id || keyOf(current.product, current.conditions) !== key);
      });
      if (missing.length === 0) return;
      for (const product of missing) queue.set(product.id, { product, conditions, client });
      // Tells the screens that these are being asked now, before the first answer is back.
      publish();
      if (!running) void run();
    },
    /** Takes over an answer the result screen already has, so the shelf does not ask the same thing again. */
    learn,
    /** Undefined unless the answer belongs to the product as it is now. */
    outcomes(product: Product, conditions: readonly string[]): Outcomes | undefined {
      const entry = known.get(product.id);
      return entry?.key === keyOf(product, conditions) ? entry.outcomes : undefined;
    },
    /** Why, in a few words, for each of these conditions that has the given outcome. */
    reasons(product: Product, conditions: readonly string[], of: readonly string[], outcome: Outcome) {
      const entry = known.get(product.id);
      if (entry?.key !== keyOf(product, conditions)) return [];
      return of.filter((id) => entry.outcomes[id] === outcome).map((conditionId) => ({ conditionId, ...entry.reasons[conditionId] }));
    },
    /** What the open results among these conditions can still tell; null when something was found or there is no answer. */
    open(product: Product, conditions: readonly string[], of: readonly string[]): OpenAnswer | null {
      const entry = known.get(product.id);
      if (entry?.key !== keyOf(product, conditions)) return null;
      return worstOpen(entry.results.filter(({ condition_id }) => of.includes(condition_id)), entry.label.mentions, (field) => nutrientLabel(field, true));
    },
    words(product: Product, conditions: readonly string[]): readonly CitedWord[] {
      const entry = known.get(product.id);
      return entry?.key === keyOf(product, conditions) ? entry.words : [];
    },
    label(product: Product, conditions: readonly string[]): ReadLabel | undefined {
      const entry = known.get(product.id);
      return entry?.key === keyOf(product, conditions) ? entry.label : undefined;
    },
    /** Being asked right now. While the connection is down nothing is, and the product stays without an answer. */
    isPending: (id: string) => !paused && (current?.product.id === id || queue.has(id)),
    isUnavailable: (product: Product, conditions: readonly string[]) => (
      (paused && queue.has(product.id)) || (
        current?.product.id !== product.id && !queue.has(product.id) && failed.get(product.id) === keyOf(product, conditions)
      )
    ),
    retry: () => wake(),
    /** What the service last said about its own answers. */
    disclaimer: () => [...known.values()].at(-1)?.disclaimer ?? '',
    forget() {
      generation += 1;
      queue = new Map();
      current = null;
      failed.clear();
      publish(new Map());
      wake();
    },
  };
}

export const evaluator = createEvaluator();

export function useEvaluations(): Evaluations {
  return useSyncExternalStore(evaluator.subscribe, evaluator.get, evaluator.get);
}
