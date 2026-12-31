import type { AnalysisResponse, ConditionResult, KnownProduct, Outcome } from '../../api/types';
import { hasTranslation, t } from '../../i18n';
import { displaySentence, displayText } from '../../i18n/displayText';
import { isWater } from '../products/water';

export type Label = (field: string) => string;
type Mention = Pick<AnalysisResponse['mentions'][number], 'id' | 'raw' | 'kind' | 'match'>;
type Reason = ConditionResult['reasons'][number];

/**
 * The word to show for a mention. A misread one ("Bugday Unu") shows the dictionary spelling it was recognised by. That
 * alias is in the label's language; `concept_name_tr` is not reliable here, most concepts only have an English name.
 */
/** Read by likeness, so the word shown may not be the one printed. */
export const isRepaired = ({ match }: Pick<Mention, 'match'>) => match.method === 'fuzzy' || match.method === 'semantic';

export function mentionName({ raw, match }: Pick<Mention, 'raw' | 'match'>): string | null {
  return displayText((isRepaired({ match }) && (match.matched_alias || match.concept_name_tr)) || raw);
}

/** The nutrients worth asking for. Diabetes rows also read carbohydrate, but only sugar can change the result. */
function askedInputs({ missing_inputs = [], reasons, outcome }: ConditionResult): string[] {
  const sugarDecides = missing_inputs.includes('sugars_g')
    || reasons.some((reason) => reason.rule_type === 'amount' && reason.outcome === outcome);
  return missing_inputs.filter((field) => field !== 'carbohydrate_g' || !sugarDecides);
}

// What the engine appends to the rule's own sentence, for its log.
const engineSuffix = /\s*\((?:varsayılan|(?:bulunan|içerebilir|beyan): .*|besin tablosu gerekli.*)\)$/u;

/** The rule table's own sentence. Precise but formal, so it lives in "Kural özeti". */
export function fullReason(reason?: Reason): string | null {
  return !reason || reason.rule_id === '-' ? null : displayText(reason.detail.trim().replace(engineSuffix, ''));
}

export function coverageText(note: string): string | null {
  return displayText(note.replace(/^DEMO:[^.]*\.\s*/u, ''));
}

const quoted = (words: readonly string[]) => words.map((word) => `“${word}”`).join(', ');

const UNRECOGNIZED_METHODS: readonly string[] = ['ambiguous', 'unknown', 'abstain', 'noise'];

/** Not one ingredient was recognised. "Gluten görünmüyor" or "Ötekilerde süt yok" would then rest on nothing. */
export const nothingKnown = (mentions: readonly Mention[]) => mentions.length > 0
  && !mentions.some(({ kind, match }) => kind === 'ingredient' && !UNRECOGNIZED_METHODS.includes(match.method));

/** Why, in one short everyday sentence. Anything it has no words for falls back to the rule's own sentence. */
export function plainReason(result: ConditionResult, reason: Reason | undefined, mentions: readonly Mention[]): string | null {
  if (!reason || reason.rule_id === '-') return null;
  const cited = mentions.filter(({ id }) => reason.mention_ids?.includes(id));
  const names = [...new Set(cited.flatMap((mention) => mentionName(mention) ?? []))];
  const full = fullReason(reason);
  // "Yazıyor" is a claim about the pack; a repaired word is only what the app made of it.
  const repaired = cited.some(isRepaired);
  switch (reason.rule_type) {
    case 'presence':
      if (names.length === 0) return full;
      return [
        t((result as ShownResult).partial === 'name' ? 'reason.presenceName' : repaired ? 'reason.presenceRead' : 'reason.presence', { words: quoted(names) }),
        reason.outcome === 'UNVERIFIED' && t('reason.unclear'),
      ].filter(Boolean).join(' ');
    case 'may_contain':
      return names.length > 0 ? t(repaired ? 'reason.mayContainRead' : 'reason.mayContain', { words: names.join(', ') }) : full;
    case 'claim':
      return result.condition_id === 'colyak' && reason.outcome === 'NO_ISSUE_FOUND' ? t('reason.glutenFree') : full;
    case 'default': {
      if (nothingKnown(mentions)) return t('reason.nothingKnown');
      const key = `reason.default.${result.condition_id}`;
      const unread = result.open_questions?.find(({ kind }) => kind === 'unread')?.mention_ids?.length ?? 0;
      // "Gluten görünmüyor" would be a claim about words the app could not read.
      if (unread > 0 && hasTranslation(`${key}.unread`)) return t(`${key}.unread` as 'reason.default.colyak.unread', { count: unread });
      if (hasTranslation(key)) return t(key);
      // The allergy rows already say it in one short sentence.
      if (result.condition_id.endsWith('_alerjisi') && full) return full;
      const coverage = coverageText(result.coverage.note_tr);
      return coverage ? t('reason.default', { coverage }) : full;
    }
    case 'amount':
      return full && reason.outcome === 'UNVERIFIED' ? `${displaySentence(full)} ${t('reason.amountUnclear')}` : full;
    default:
      return full;
  }
}

export const OUTCOME_SEVERITY: Record<Outcome, number> = {
  NOT_SUITABLE: 1,
  CAUTION: 2,
  UNVERIFIED: 3,
  NO_ISSUE_FOUND: 4,
};

export type ResultAction = { kind: 'add_nutrient'; field: string } | { kind: 'fix_text' };
export interface CardLine {
  text: string;
  action: ResultAction | null;
}

interface MissingNutritionLine extends CardLine {
  action: Extract<ResultAction, { kind: 'add_nutrient' }>;
}

export function summaryStrip(results: readonly ConditionResult[]): { outcome: Outcome; count: number }[] {
  const counts = new Map<Outcome, number>();
  for (const { outcome } of results) {
    counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
  }
  return [...counts]
    .sort(([a], [b]) => OUTCOME_SEVERITY[a] - OUTCOME_SEVERITY[b])
    .map(([outcome, count]) => ({ outcome, count }));
}

/** Marks a result the app itself holds back, because part of the photo could not be read. */
/** `statements`: no list, but a sentence of the pack ("süt içerebilir") beside the name. A word may then come from either. */
export type ReadFrom = 'photo' | 'record' | 'name' | 'statements' | 'water';

export const readFrom = (record?: KnownProduct | null): ReadFrom => (
  !record ? 'photo' : isWater(record) ? 'water' : record.ingredients_text ? 'record' : record.pack_statements?.length ? 'statements' : 'name');
export type ShownResult = ConditionResult & {
  unreadLines?: ReadFrom;
  /** The text is not the whole label in front of the user, whatever the outcome. */
  partial?: ReadFrom;
  /** The label claims to be free of it ("glutensiz"), whatever became of the outcome. */
  claimed?: boolean;
};

/**
 * A skipped "içerebilir" line looks exactly like a clean label. Until the user has checked the text, "Engel bulunmadı"
 * becomes "Doğrulanamadı"; the other outcomes rest on what was read and stay. Applied once, before the answer is kept,
 * so every screen shows the same thing.
 */
export function withUnreadLines(response: AnalysisResponse, from: ReadFrom = 'photo'): AnalysisResponse {
  const { explanation: _, ...rest } = response;
  return {
    ...rest,
    results: response.results.map((result): ShownResult => {
      const reasons = result.reasons.filter(({ outcome }) => outcome !== 'NO_ISSUE_FOUND');
      const claimed = result.reasons.some(({ rule_type }) => rule_type === 'claim');
      // A name says what is in the product, never what is not: there every open condition has the same reason. So has water.
      return result.outcome === 'NO_ISSUE_FOUND' || ((from === 'name' || from === 'statements' || from === 'water') && result.outcome === 'UNVERIFIED')
        ? { ...result, reasons, outcome: 'UNVERIFIED', outcome_label_tr: 'Doğrulanamadı', unreadLines: from, partial: from, claimed }
        : { ...result, reasons, partial: from, claimed };
    }),
  };
}

type Cause =
  | { kind: 'unread_lines' | 'record_only' | 'name_only' | 'water' }
  | { kind: 'no_rules' }
  | { kind: 'missing_inputs' | 'unknown_mentions'; items: readonly string[] }
  | { kind: 'may_contain'; phrases: readonly string[] }
  | { kind: 'other'; reason?: Reason; text: string | null };

function decidingReason(result: ConditionResult): Reason | undefined {
  const own = result.reasons.filter((reason) => reason.outcome === result.outcome);
  // A missing number is asked for in its own words; another reason explains more.
  return own.find(({ rule_type }) => rule_type !== 'missing_data') ?? own[0];
}

function mayContainPhrases(reasons: readonly Reason[], mentions: readonly Mention[]): string[] {
  // The engine uses uncertainty for both unreadable mentions and its may-contain fallback; only the structured
  // fields tell them apart: no rule id, uncertainty type, and every cited mention a recognised may-contain one.
  const byId = new Map(mentions.map((mention) => [mention.id, mention]));
  const phrases = reasons.filter(({ rule_id, rule_type, mention_ids }) => rule_id === '-' && rule_type === 'uncertainty'
    && mention_ids?.length
    && mention_ids.every((id) => {
      const mention = byId.get(id);
      return mention?.kind === 'may_contain' && mention.match && !UNRECOGNIZED_METHODS.includes(mention.match.method);
    }))
    .flatMap(({ mention_ids }) => mention_ids ?? [])
    .map((id) => mentionName(byId.get(id)!));
  return [...new Set(phrases.flatMap((phrase) => (phrase ? [phrase] : [])))];
}

export function unverifiedCauses(result: ShownResult, mentions: readonly Mention[]): Cause[] {
  if (result.unreadLines) return [{ kind: ({ photo: 'unread_lines', record: 'record_only', name: 'name_only', statements: 'name_only', water: 'water' } as const)[result.unreadLines] }];
  const causes: Cause[] = [];
  if (result.coverage.active_rules === 0) causes.push({ kind: 'no_rules' });
  const asked = askedInputs(result);
  if (asked.length) causes.push({ kind: 'missing_inputs', items: asked });
  if (result.unknown_mentions?.length) causes.push({ kind: 'unknown_mentions', items: result.unknown_mentions });
  const phrases = mayContainPhrases(result.reasons, mentions);
  if (phrases.length) causes.push({ kind: 'may_contain', phrases });
  if (causes.length > 0) return causes;
  const reason = decidingReason(result);
  return [{ kind: 'other', reason, text: plainReason(result, reason, mentions) }];
}

function describeMissingNutrition(items: readonly string[], label: Label, partial = false): MissingNutritionLine {
  const fields = [...new Set(items)].map((item) => (
    item === 'sodium_g' ? t('nutrition.saltOrSodium') : label(item)
  )).join(', ');
  return {
    text: t(partial ? 'outcomeLine.partialMissingInputs' : 'outcomeLine.missingInputs', { fields }),
    action: { kind: 'add_nutrient', field: items.includes('sodium_g') ? 'salt_g' : items[0] },
  };
}

export function additionalMissingNutrition(result: ConditionResult, label: Label): MissingNutritionLine | null {
  const asked = askedInputs(result);
  return OUTCOME_SEVERITY[result.outcome] < OUTCOME_SEVERITY.UNVERIFIED && asked.length
    ? describeMissingNutrition(asked, label, true)
    : null;
}

function describeCause(cause: Cause, label: Label): CardLine {
  switch (cause.kind) {
    case 'unread_lines':
      return { text: t('outcomeLine.unreadLines'), action: { kind: 'fix_text' } };
    case 'record_only':
      return { text: t('record.line'), action: null };
    case 'name_only':
      return { text: t('record.nameLine'), action: null };
    case 'water':
      return { text: t('record.waterLine'), action: null };
    case 'no_rules':
      return { text: t('outcomeLine.noRules'), action: null };
    case 'missing_inputs':
      return describeMissingNutrition(cause.items, label);
    case 'unknown_mentions':
      return {
        text: t('outcomeLine.unknownMentions', { count: new Set(cause.items).size }),
        action: { kind: 'fix_text' },
      };
    case 'may_contain':
      return { text: t('outcomeLine.mayContain', { phrase: cause.phrases.join(', ') }), action: null };
    case 'other':
      return { text: cause.text ?? t('outcomeLine.uncertain'), action: null };
  }
}

export function cardLine(result: ConditionResult, mentions: readonly Mention[], label: Label): CardLine {
  if (result.outcome === 'UNVERIFIED') {
    return describeCause(unverifiedCauses(result, mentions)[0], label);
  }
  const reason = decidingReason(result);
  const phrases = reason ? mayContainPhrases([reason], mentions) : [];
  return {
    text: plainReason(result, reason, mentions) ?? (phrases.length
      ? describeCause({ kind: 'may_contain', phrases }, label).text
      : t(`outcomeLine.fallback.${result.outcome}`)),
    action: null,
  };
}

/**
 * Sugar or salt under the legal "low" limit of EU claims, when that is all there is to say. The outcome stays "Doğrulanamadı": the limit
 * is one for labels, and whether the product suits a person depends on more. Null when anything else is still open.
 */
export function lowAmount(result: ConditionResult, mentions: readonly Mention[]): { what: 'sugar' | 'salt' | 'sodium'; amount: string; per: string } | null {
  if (result.outcome !== 'UNVERIFIED') return null;
  const [cause] = unverifiedCauses(result, mentions);
  if (cause.kind !== 'other' || cause.reason?.rule_type !== 'amount') return null;
  const [, name, amount, per] = /^(şekerler|tuz|sodyum) ([\d.,]+ g)(?: → sodyum [\d.,]+ g)? \/ (100 (?:g|ml)) \(≤/u.exec(cause.reason.detail) ?? [];
  const what = ({ şekerler: 'sugar', tuz: 'salt', sodyum: 'sodium' } as const)[name as 'tuz'];
  return what ? { what, amount, per } : null;
}

/** The reason in a few words, for a line on the shopping list where the whole sentence does not fit. */
export function shortReason(result: ConditionResult, mentions: readonly Mention[], label: Label): string {
  if (result.outcome === 'UNVERIFIED') {
    const [cause] = unverifiedCauses(result, mentions);
    if (cause.kind === 'missing_inputs') return t('short.missing', { field: label(cause.items[0] === 'sodium_g' ? 'salt_g' : cause.items[0]) });
    if (cause.kind === 'may_contain') return t('results.mayContain', { word: cause.phrases.join(', ') });
    if (cause.kind !== 'other') return t(`short.${cause.kind}`);
  }
  const reason = decidingReason(result);
  // By the mention, not the rule: a trace warning also reaches conditions that have no rule for traces.
  const names = mentions.filter(({ id }) => reason?.mention_ids?.includes(id)).flatMap((mention) => {
    const word = mentionName(mention);
    return word ? [mention.kind === 'may_contain' ? t('results.mayContain', { word }) : word] : [];
  });
  // "Gluten" on the list and "gluten" in the warning under it are one reason.
  const plain = names.map((name) => name.toLocaleLowerCase('tr-TR'));
  if (names.length > 0) return names.filter((_, index) => plain.indexOf(plain[index]) === index).join(', ');
  if (reason?.rule_type === 'amount') return fullReason(reason)?.replace(/\s*\([^()]*\)$/u, '') ?? t('short.unsure');
  const key = `short.default.${result.condition_id}`;
  if (reason?.rule_type === 'default') {
    if (nothingKnown(mentions)) return t('short.nothingKnown');
    if (hasTranslation(key)) return t(key);
    const allergen = `condition.short.${result.condition_id}`;
    if (result.condition_id.endsWith('_alerjisi') && hasTranslation(allergen)) {
      return t('short.notSeen', { name: t(allergen).toLocaleLowerCase('tr-TR') });
    }
  }
  return t('short.unsure');
}

export function uncertaintyLines(result: ConditionResult, mentions: readonly Mention[], label: Label): string[] {
  if (result.outcome === 'UNVERIFIED') {
    const causes = unverifiedCauses(result, mentions);
    return causes[0].kind === 'other' ? [] : causes.map((cause) => describeCause(cause, label).text);
  }
  const phrases = mayContainPhrases(result.reasons, mentions);
  return phrases.length ? [describeCause({ kind: 'may_contain', phrases }, label).text] : [];
}

function causeKey(cause: Cause): string | null {
  switch (cause.kind) {
    case 'unread_lines':
    case 'record_only':
    case 'name_only':
    case 'water':
    case 'no_rules':
      return cause.kind;
    case 'missing_inputs':
    case 'unknown_mentions':
      return JSON.stringify([cause.kind, [...new Set(cause.items)].sort()]);
    case 'may_contain':
      return JSON.stringify([cause.kind, [...cause.phrases].sort()]);
    case 'other':
      return cause.reason && cause.text
        ? JSON.stringify([cause.kind, cause.reason.rule_id, cause.reason.rule_version, cause.text])
        : null;
  }
}

export function allUnverifiedSameCause(
  results: readonly ConditionResult[],
  mentions: readonly Mention[] = [],
): Cause['kind'] | null {
  if (results.length === 0 || results.some(({ outcome }) => outcome !== 'UNVERIFIED')) {
    return null;
  }
  const first = unverifiedCauses(results[0], mentions)[0];
  const key = causeKey(first);
  return key !== null && results.every((result) => causeKey(unverifiedCauses(result, mentions)[0]) === key)
    ? first.kind
    : null;
}
