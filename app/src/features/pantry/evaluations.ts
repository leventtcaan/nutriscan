import { useSyncExternalStore } from 'react';
import type { ApiClient } from '../../api/client';
import { MAX_CONDITIONS } from '../../api/http';
import type { ConditionResult, Outcome } from '../../api/types';
import type { Person } from '../../state/people';
import { OUTCOME_SEVERITY, withUnreadLines } from '../results/outcomeExplanation';
import { buildAnalysisRequest } from '../review/reviewModel';
import type { Product } from './pantryStore';

type Outcomes = Readonly<Record<string, Outcome>>;
export type Evaluations = ReadonlyMap<string, { key: string; outcomes: Outcomes }>;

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

const keyOf = ({ ingredientsText, basis, nutrition, complete }: Product, conditions: readonly string[]) => (
  JSON.stringify([ingredientsText, basis, nutrition, complete, conditions])
);

/** Answers for the badges on the shelf. Memory only: a stored answer would outlive the rules and conditions it came from. */
export function createEvaluator({ now = Date.now, wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); }) } = {}) {
  let known: Evaluations = new Map();
  let queue = new Map<string, { product: Product; conditions: readonly string[]; client: ApiClient }>();
  let running = false;
  let pausedUntil = 0;
  let sent: number[] = [];
  const listeners = new Set<() => void>();

  function publish(next: Evaluations) {
    known = next;
    listeners.forEach((listener) => listener());
  }

  async function run() {
    running = true;
    try {
      while (queue.size > 0) {
        sent = sent.filter((time) => time > now() - 60_000);
        if (sent.length >= PER_MINUTE) {
          await wait(sent[0] + 60_000 - now() + 1);
          continue;
        }
        const [id, { product, conditions, client }] = queue.entries().next().value!;
        queue.delete(id);
        sent.push(...Array.from({ length: Math.ceil(conditions.length / MAX_CONDITIONS) }, now));
        const answer = await client.createAnalysis(buildAnalysisRequest(product, conditions));
        const { results } = product.complete ? answer : withUnreadLines(answer);
        publish(new Map(known).set(id, { key: keyOf(product, conditions), outcomes: outcomesOf(results) }));
      }
    } catch {
      // No badge is better than a wrong one. The shelf stays usable and asks again later.
      queue = new Map();
      pausedUntil = now() + PAUSE_AFTER_ERROR;
    } finally {
      running = false;
    }
  }

  return {
    get: () => known,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Asks for products that have no answer for exactly this text and these conditions. */
    want(products: readonly Product[], conditions: readonly string[], client: ApiClient) {
      if (conditions.length === 0 || now() < pausedUntil) return;
      for (const product of products) {
        if (known.get(product.id)?.key !== keyOf(product, conditions)) queue.set(product.id, { product, conditions, client });
      }
      if (!running) void run();
    },
    /** Null unless the answer belongs to the product as it is now. */
    outcomes(product: Product, conditions: readonly string[]): Outcomes | undefined {
      const entry = known.get(product.id);
      return entry?.key === keyOf(product, conditions) ? entry.outcomes : undefined;
    },
    forget() {
      queue = new Map();
      publish(new Map());
    },
  };
}

export const evaluator = createEvaluator();

export function useEvaluations(): Evaluations {
  return useSyncExternalStore(evaluator.subscribe, evaluator.get, evaluator.get);
}
