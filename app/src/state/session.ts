import { useSyncExternalStore } from 'react';
import type { components } from '../api/schema';
import type { AnalysisResponse, ConditionInfo } from '../api/types';

type Nutrition = components['schemas']['Nutrition'];
export type NutritionField = Exclude<keyof Nutrition, 'basis'>;

export interface Draft {
  ingredientsText: string;
  basis: Nutrition['basis'];
  nutrition: Partial<Record<NutritionField, string>>;
}

export interface Session {
  selected: string[];
  catalog: ConditionInfo[];
  draft: Draft;
  reviewTouched: ReadonlySet<string>;
  /** Last answer, kept in memory only so the "Neden?" screen can read it; never written to disk. */
  analysis: AnalysisResponse | null;
}

export const emptyDraft: Draft = { ingredientsText: '', basis: 'per_100g', nutrition: {} };

const emptyTouched: ReadonlySet<string> = new Set();
let session: Session = { selected: [], catalog: [], draft: emptyDraft, reviewTouched: emptyTouched, analysis: null };
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSession(): Session {
  return session;
}

export function updateSession(patch: Partial<Session>): void {
  session = { ...session, ...patch };
  listeners.forEach((listener) => listener());
}

export function resetDraft(): void {
  updateSession({ draft: emptyDraft, reviewTouched: emptyTouched, analysis: null });
}

export function resetSession(): void {
  updateSession({ selected: [], catalog: [], draft: emptyDraft, reviewTouched: emptyTouched, analysis: null });
}

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession, getSession);
}
