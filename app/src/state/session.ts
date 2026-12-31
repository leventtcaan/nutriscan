import { useSyncExternalStore } from 'react';
import type { components } from '../api/schema';
import type { AnalysisResponse, ConditionInfo, KnownProduct } from '../api/types';
import { nutrientInRange } from '../features/review/reviewModel';
import type { Person } from './profileStorage';
import type { PackId, ScannedLabel } from '../features/scan/types';

type Nutrition = components['schemas']['Nutrition'];
export type NutritionField = Exclude<keyof Nutrition, 'basis'>;
export type Basis = Nutrition['basis'];

export interface Draft {
  ingredientsText: string;
  basis: Basis;
  /**
   * Typed by the user or read from the photo. No question is asked about a read number: no amount rule ever gives a
   * positive result, so compared with sending none a misread one cannot soften the answer. "Ayrıntılar" shows it with a way to fix it.
   */
  nutrition: Partial<Record<NutritionField, string>>;
}

export interface Session {
  /** Null means the user themselves. Kept on the phone, never sent. */
  personName: string | null;
  /** The active person's conditions. */
  selected: string[];
  /** Everyone at home, the active person included. */
  people: Person[];
  personId: string | null;
  catalog: ConditionInfo[];
  /** Last known names of the chosen conditions, for when the list could not be fetched. */
  conditionNames: Record<string, string>;
  draft: Draft;
  /** The scan this draft started from; null when the text was typed by hand. */
  label: ScannedLabel | null;
  /** Part of the label could not be read and the user has not checked the text against the pack yet. */
  unread: boolean;
  /** Which product this is, when its barcode or front named it. */
  pack: PackId | null;
  /** Set while the text is somebody's record of this product and not its own label; `unread` is true then. */
  record: KnownProduct | null;
  /** The text no longer matches the photo. */
  textEdited: boolean;
  /** Typed on the text screen but not submitted yet. */
  unsentText: string | null;
  /** Nutrients the user said are not on the label. */
  absent: ReadonlySet<string>;
  /** The product in "Dolap" this one replaces when saved. `opened` while it is shown as stored, not looked at again. */
  stored: { id: string; opened: boolean; name?: string; checkedAt?: number } | null;
  /** The revision that matches what is stored; a later one means there is something to update. */
  storedRevision: number | null;
  /** This product's place among the ones looked at today (`state/trip.ts`); null until it has its first answer. */
  tripId: string | null;
  /** Set while the same pack is photographed again, so the new photo takes the old one's place. */
  retakeOf: string | null;
  /** Grows whenever the request changes; the result screen asks again then. */
  revision: number;
  /** Last answer, kept in memory only so the "Neden?" screen can read it; never written to disk. */
  analysis: AnalysisResponse | null;
}

export const emptyDraft: Draft = { ingredientsText: '', basis: 'per_100g', nutrition: {} };

const emptyProduct = {
  draft: emptyDraft, label: null, unread: false, textEdited: false, unsentText: null, absent: new Set<string>(), analysis: null,
  storedRevision: null, tripId: null, retakeOf: null, pack: null, record: null,
} satisfies Partial<Session>;

let session: Session = { personName: null, selected: [], people: [], personId: null, catalog: [], conditionNames: {}, revision: 0, stored: null, ...emptyProduct };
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
  if (patch.selected && !patch.people) {
    const { selected, personId, people } = session;
    session.people = people.map((person) => (person.id === personId ? { ...person, conditions: selected } : person));
  }
  listeners.forEach((listener) => listener());
}

/** Changes one person's conditions, whoever is active at that moment. */
export function setConditions(personId: string, conditions: string[]): void {
  updateSession({
    people: session.people.map((person) => (person.id === personId ? { ...person, conditions } : person)),
    ...(personId === session.personId && { selected: conditions }),
  });
}

function changeRequest(patch: Partial<Session>): void {
  updateSession({ ...patch, revision: session.revision + 1 });
}

/** Ask again with the same product, for example after the person or their conditions changed. */
export function requestAgain(): void {
  const unchanged = storedUnchanged(session);
  changeRequest({});
  if (unchanged) updateSession({ storedRevision: session.revision });
}

/** A new text or photo for the same place in "Dolap", if one was chosen. */
function lookedAgain(): Pick<Session, 'stored' | 'tripId'> {
  return { stored: session.stored && { ...session.stored, opened: false }, tripId: session.retakeOf };
}

export function startManual(): void {
  changeRequest({ ...emptyProduct, ...lookedAgain() });
}

interface StoredProduct extends Draft {
  id: string;
  complete: boolean;
  name?: string;
  checkedAt?: number;
  barcode?: string;
  picture?: string;
}

export function startFromProduct({ id, ingredientsText, basis, nutrition, complete, name, checkedAt, barcode, picture }: StoredProduct): void {
  changeRequest({ ...emptyProduct, draft: { ingredientsText, basis, nutrition }, unread: !complete, stored: { id, opened: true, name, checkedAt }, pack: barcode ? { barcode, name: name ?? null, picture } : null });
  updateSession({ storedRevision: session.revision });
}

/** What is known without the pack: the recorded ingredients, else the foods the name itself says ("lor peyniri"). */
export function recordedText({ ingredients_text, name_foods, pack_statements = [] }: KnownProduct): string {
  const parts = [ingredients_text, name_foods, ...pack_statements].filter((part): part is string => Boolean(part?.trim()));
  // Each is a sentence of its own: "Eser miktarda süt içerebilir" must not run into the list before it.
  return parts.length > 1 ? parts.map((part) => `${part.trim().replace(/[.,;\s]+$/u, '')}.`).join('\n') : parts[0] ?? '';
}

/** Sent in place of the ingredients when only the nutrition of a product is recorded; it names no food. */
const NO_TEXT = '-';

/** What is recorded, in the form the user's own label takes. Null when nothing is known but the name. */
export function recordedDraft(record: KnownProduct): Draft | null {
  const { basis = 'per_100g', ...values } = record.nutrition ?? {};
  const nutrition = Object.fromEntries(Object.entries(values).flatMap(([field, value]) => (
    typeof value === 'number' && nutrientInRange(field, String(value)) ? [[field, String(value).replace('.', ',')]] : [])));
  const text = recordedText(record);
  return text || Object.keys(nutrition).length > 0 ? { ingredientsText: text || NO_TEXT, basis, nutrition } : null;
}

/** Shows what somebody recorded for a product, until its own label is photographed. */
export function startFromRecord(record: KnownProduct): void {
  changeRequest({
    ...emptyProduct, stored: null, unread: true, record, pack: { barcode: record.barcode, name: record.name, picture: record.photo ?? null },
    draft: recordedDraft(record) ?? emptyDraft,
  });
}

/** The ingredients of the open product were found after its name had answered. It stays the same product in the list. */
export function completeRecord(record: KnownProduct): void {
  changeRequest({ record, unread: true, draft: recordedDraft(record) ?? emptyDraft });
}

/** The next scan or text takes this product's place in "Dolap"; null makes it a product of its own. */
export function replaceStored(id: string | null, name?: string): void {
  updateSession({ stored: id === null ? null : { id, opened: false, name }, storedRevision: null, retakeOf: null });
}

/** The next photo or text is the same pack again. */
export function retake(): void {
  updateSession({ retakeOf: session.tripId });
}

/** Opens a product looked at earlier today, exactly as it was left. */
export function startFromTrip({ id, ...open }: Pick<Session, 'draft' | 'label' | 'unread' | 'textEdited' | 'absent' | 'stored'> & Partial<Pick<Session, 'pack' | 'record'>> & { id: string }): void {
  changeRequest({ ...emptyProduct, ...open, tripId: id });
}

/** True while a product from "Dolap" is shown exactly as stored. */
export function storedUnchanged({ stored, storedRevision, revision }: Session): boolean {
  return Boolean(stored?.opened) && storedRevision === revision;
}

export function resetSession(): void {
  changeRequest({ personName: null, selected: [], people: [], personId: null, catalog: [], conditionNames: {}, stored: null, ...emptyProduct });
}

/** Starts a new product from a scan. The same scan again changes nothing, so corrections survive navigation and errors. */
export function startFromLabel(label: ScannedLabel): void {
  if (label === session.label) return;
  changeRequest({
    ...emptyProduct,
    ...lookedAgain(),
    label,
    // The same pack again is still the same product.
    pack: label.pack ?? (session.retakeOf === null ? null : session.pack),
    unread: !label.complete,
    draft: { ingredientsText: label.ingredientsText, basis: label.basis, nutrition: Object.fromEntries(
      Object.entries(label.nutrition).filter(([field, value]) => nutrientInRange(field, value)),
    ) },
  });
}

export function submitText(text: string): void {
  const { draft, label, textEdited, record } = session;
  // "Süt içerebilir" was known before anybody typed the list; what is typed must not make it go away.
  const known = record && !record.ingredients_text ? record.pack_statements ?? [] : [];
  const ingredientsText = [text, ...known.filter((statement) => !text.includes(statement.trim()))].join('\n');
  changeRequest({
    draft: { ...draft, ingredientsText },
    unread: false,
    record: null,
    textEdited: label !== null && (textEdited || ingredientsText !== draft.ingredientsText),
    unsentText: null,
  });
}

export function setNutrient(field: NutritionField, value: string, basis: Basis): void {
  const { draft, absent } = session;
  const kept = { ...(basis === draft.basis ? draft.nutrition : {}) };
  // The label states one of the two; keeping both could send contradicting numbers.
  if (field === 'salt_g') delete kept.sodium_g;
  if (field === 'sodium_g') delete kept.salt_g;
  changeRequest({
    draft: { ...draft, basis, nutrition: { ...kept, [field]: value } },
    absent: new Set([...absent].filter((item) => item !== field)),
  });
}

export function markAbsent(field: NutritionField): void {
  const nutrition = { ...session.draft.nutrition };
  // Salt and sodium answer the same question, so "not on the label" takes away whichever was given.
  for (const key of field === 'salt_g' || field === 'sodium_g' ? ['salt_g', 'sodium_g'] as const : [field]) delete nutrition[key];
  changeRequest({ draft: { ...session.draft, nutrition }, absent: new Set([...session.absent, field]) });
}

export function unreadLines({ unread }: Session): boolean {
  return unread;
}

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession, getSession);
}
