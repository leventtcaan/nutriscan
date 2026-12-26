import { useSyncExternalStore } from 'react';
import type { components } from '../api/schema';
import type { AnalysisResponse, ConditionInfo } from '../api/types';
import { nutrientInRange } from '../features/review/reviewModel';
import type { LabelNutrient, ScannedLabel } from '../features/scan/types';

type Nutrition = components['schemas']['Nutrition'];
export type NutritionField = Exclude<keyof Nutrition, 'basis'>;
export type Basis = Nutrition['basis'];

export interface Draft {
  ingredientsText: string;
  basis: Basis;
  /** Only values the user typed or confirmed; a number merely read from the photo stays in `label.nutrition`. */
  nutrition: Partial<Record<NutritionField, string>>;
}

export interface Session {
  /** Null means the user themselves. Kept on the phone, never sent. */
  personName: string | null;
  selected: string[];
  catalog: ConditionInfo[];
  draft: Draft;
  /** The scan this draft started from; null when the text was typed by hand. */
  label: ScannedLabel | null;
  /** The user went through the text on the text screen, so lines the camera could not read no longer matter. */
  textChecked: boolean;
  /** The text no longer matches the photo. */
  textEdited: boolean;
  /** Typed on the text screen but not submitted yet. */
  unsentText: string | null;
  /** Nutrients the user said are not on the label. */
  absent: ReadonlySet<string>;
  /** Grows whenever the request changes; the result screen asks again then. */
  revision: number;
  /** Last answer, kept in memory only so the "Neden?" screen can read it; never written to disk. */
  analysis: AnalysisResponse | null;
}

export const emptyDraft: Draft = { ingredientsText: '', basis: 'per_100g', nutrition: {} };

const emptyProduct = {
  draft: emptyDraft, label: null, textChecked: false, textEdited: false, unsentText: null, absent: new Set<string>(), analysis: null,
} satisfies Partial<Session>;

let session: Session = { personName: null, selected: [], catalog: [], revision: 0, ...emptyProduct };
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

function changeRequest(patch: Partial<Session>): void {
  updateSession({ ...patch, revision: session.revision + 1 });
}

/** Ask again with the same product, for example after the person or their conditions changed. */
export function requestAgain(): void {
  changeRequest({});
}

export function startManual(): void {
  changeRequest(emptyProduct);
}

export function resetSession(): void {
  changeRequest({ personName: null, selected: [], catalog: [], ...emptyProduct });
}

/** Starts a new product from a scan. The same scan again changes nothing, so corrections survive navigation and errors. */
export function startFromLabel(label: ScannedLabel): void {
  if (label === session.label) return;
  changeRequest({
    ...emptyProduct,
    label,
    draft: { ingredientsText: label.ingredientsText, basis: label.basis, nutrition: {} },
  });
}

export function submitText(ingredientsText: string): void {
  const { draft, label, textEdited } = session;
  changeRequest({
    draft: { ...draft, ingredientsText },
    textChecked: true,
    textEdited: label !== null && (textEdited || ingredientsText !== draft.ingredientsText),
    unsentText: null,
  });
}

export function setNutrient(field: NutritionField, value: string, basis: Basis): void {
  const { draft, absent } = session;
  const kept = basis === draft.basis ? draft.nutrition : {};
  changeRequest({
    draft: { ...draft, basis, nutrition: { ...kept, [field]: value } },
    absent: new Set([...absent].filter((item) => item !== field)),
  });
}

export function markAbsent(field: NutritionField): void {
  const { [field]: _, ...nutrition } = session.draft.nutrition;
  changeRequest({ draft: { ...session.draft, nutrition }, absent: new Set([...session.absent, field]) });
}

/** The number read from the photo that still waits for the user's "yes"; null when there is nothing to ask. */
export function pendingReading(field: string, { label, draft, absent }: Session = session): string | null {
  const value = label?.nutrition[field as LabelNutrient];
  if (value === undefined || absent.has(field) || draft.nutrition[field as NutritionField] !== undefined) return null;
  return nutrientInRange(field, value) ? value : null;
}

export function confirmReading(field: NutritionField): void {
  const value = pendingReading(field);
  if (value !== null && session.label) setNutrient(field, value, session.label.basis);
}

export function unreadLines({ label, textChecked }: Session): boolean {
  return label !== null && !label.complete && !textChecked;
}

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession, getSession);
}
