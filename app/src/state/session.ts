import { useSyncExternalStore } from 'react';
import type { components } from '../api/schema';
import type { ConditionInfo } from '../api/types';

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
}

export const emptyDraft: Draft = { ingredientsText: '', basis: 'per_100g', nutrition: {} };

let session: Session = { selected: [], catalog: [], draft: emptyDraft };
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
  updateSession({ draft: emptyDraft });
}

export function resetSession(): void {
  updateSession({ selected: [], catalog: [], draft: emptyDraft });
}

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession, getSession);
}
