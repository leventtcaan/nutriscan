import type { AnalysisResponse, ConditionResult, Outcome } from '../../api/types';
import { t } from '../../i18n';
import { displayText } from '../../i18n/displayText';

type Label = (field: string) => string;
type Mention = Pick<AnalysisResponse['mentions'][number], 'id' | 'raw' | 'kind' | 'match'>;
type Reason = ConditionResult['reasons'][number];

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
type ShownResult = ConditionResult & { unreadLines?: true };

/**
 * A skipped "içerebilir" line looks exactly like a clean label. Until the user has checked the text, "Engel bulunmadı"
 * becomes "Doğrulanamadı"; the other outcomes rest on what was read and stay. Applied once, before the answer is kept,
 * so every screen shows the same thing.
 */
export function withUnreadLines(response: AnalysisResponse): AnalysisResponse {
  const { explanation: _, ...rest } = response;
  return {
    ...rest,
    results: response.results.map((result): ShownResult => {
      const reasons = result.reasons.filter(({ outcome }) => outcome !== 'NO_ISSUE_FOUND');
      return result.outcome === 'NO_ISSUE_FOUND'
        ? { ...result, reasons, outcome: 'UNVERIFIED', outcome_label_tr: 'Doğrulanamadı', unreadLines: true }
        : { ...result, reasons };
    }),
  };
}

type Cause =
  | { kind: 'unread_lines' }
  | { kind: 'no_rules' }
  | { kind: 'missing_inputs' | 'unknown_mentions'; items: readonly string[] }
  | { kind: 'may_contain'; phrases: readonly string[] }
  | { kind: 'other'; reason?: Reason };

function decidingReason(result: ConditionResult): Reason | undefined {
  return result.reasons.find((reason) => reason.outcome === result.outcome);
}

const UNRECOGNIZED_METHODS: readonly string[] = ['ambiguous', 'unknown', 'abstain', 'noise'];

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
    .map((id) => displayText(byId.get(id)!.raw));
  return [...new Set(phrases.flatMap((phrase) => (phrase ? [phrase] : [])))];
}

function unverifiedCauses(result: ShownResult, mentions: readonly Mention[]): Cause[] {
  if (result.unreadLines) return [{ kind: 'unread_lines' }];
  const causes: Cause[] = [];
  if (result.coverage.active_rules === 0) causes.push({ kind: 'no_rules' });
  if (result.missing_inputs?.length) causes.push({ kind: 'missing_inputs', items: result.missing_inputs });
  if (result.unknown_mentions?.length) causes.push({ kind: 'unknown_mentions', items: result.unknown_mentions });
  const phrases = mayContainPhrases(result.reasons, mentions);
  if (phrases.length) causes.push({ kind: 'may_contain', phrases });
  return causes.length > 0 ? causes : [{ kind: 'other', reason: decidingReason(result) }];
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
  return OUTCOME_SEVERITY[result.outcome] < OUTCOME_SEVERITY.UNVERIFIED && result.missing_inputs?.length
    ? describeMissingNutrition(result.missing_inputs, label, true)
    : null;
}

function describeCause(cause: Cause, label: Label): CardLine {
  switch (cause.kind) {
    case 'unread_lines':
      return { text: t('outcomeLine.unreadLines'), action: { kind: 'fix_text' } };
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
      return { text: ruleDetail(cause.reason) ?? t('outcomeLine.uncertain'), action: null };
  }
}

export function ruleDetail(reason?: Reason): string | null {
  return !reason || reason.rule_id === '-' ? null : displayText(reason.detail);
}

export function cardLine(result: ConditionResult, mentions: readonly Mention[], label: Label): CardLine {
  if (result.outcome === 'UNVERIFIED') {
    return describeCause(unverifiedCauses(result, mentions)[0], label);
  }
  const reason = decidingReason(result);
  const phrases = reason ? mayContainPhrases([reason], mentions) : [];
  return {
    text: ruleDetail(reason) ?? (phrases.length
      ? describeCause({ kind: 'may_contain', phrases }, label).text
      : t(`outcomeLine.fallback.${result.outcome}`)),
    action: null,
  };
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
    case 'no_rules':
      return cause.kind;
    case 'missing_inputs':
    case 'unknown_mentions':
      return JSON.stringify([cause.kind, [...new Set(cause.items)].sort()]);
    case 'may_contain':
      return JSON.stringify([cause.kind, [...cause.phrases].sort()]);
    case 'other':
      return cause.reason && ruleDetail(cause.reason)
        ? JSON.stringify([cause.kind, cause.reason.rule_id, cause.reason.rule_version, cause.reason.detail])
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
