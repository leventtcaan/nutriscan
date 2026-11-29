import type { ConditionInfo } from '../../api/types';

export function reconcileSelection(
  saved: readonly string[],
  conditions: readonly ConditionInfo[],
): { selected: string[]; removed: string[] } {
  const available = new Set(conditions.map((condition) => condition.condition_id));
  const selected: string[] = [];
  const removed: string[] = [];
  for (const id of new Set(saved)) {
    (available.has(id) ? selected : removed).push(id);
  }
  return { selected, removed };
}

export function toggleSelection(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id];
}
