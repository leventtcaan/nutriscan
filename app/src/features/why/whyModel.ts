import type { AnalysisResponse, ConditionInfo, Outcome } from '../../api/types';
import { t } from '../../i18n';
import { findForbidden } from '../../i18n/forbidden';
import { NUTRITION_FIELDS } from '../review/reviewModel';
import { coverageNoteText } from '../results/resultsModel';

export interface WhyReason {
  /** null for the service's "-" placeholder (no rule behind an uncertainty or out-of-scope reason). */
  ruleId: string | null;
  label: string;
  detail: string | null;
  source: string;
}

export interface WhyMention {
  id: string;
  text: string;
  concept: string | null;
  allergenGroup: string | null;
}

export interface WhyResearch {
  source: string | undefined;
  relation: string | null;
  version: string | null;
  url: string | null;
}

export type WhyView = { status: 'missing' } | {
  status: 'content';
  name: string;
  outcome: Outcome;
  label: string;
  accessibilityLabel: string;
  reasons: WhyReason[];
  sources: { text: string; url: string | null }[];
  matched: WhyMention[];
  unknown: string[];
  coverageNote: string;
  missingInputs: string[];
  research: WhyResearch[];
};

function allowedText(text: string | undefined): string | null {
  return text !== undefined && findForbidden(text).length === 0 ? text : null;
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

export function viewFromWhy(
  response: AnalysisResponse | null,
  conditionId: string,
  catalog: readonly ConditionInfo[],
): WhyView {
  const result = response?.results.find((row) => row.condition_id === conditionId);
  if (!response || !result) {
    return { status: 'missing' };
  }

  const name = catalog.find((row) => row.condition_id === conditionId)?.name_tr ?? conditionId;
  const label = t(`outcome.${result.outcome}`);
  const mentionById = new Map(response.mentions.map((mention) => [mention.id, mention]));

  const reasons = result.reasons.map((reason): WhyReason => ({
    ruleId: reason.rule_id === '-' ? null : reason.rule_id,
    label: t(`outcome.${reason.outcome}`),
    detail: allowedText(reason.detail),
    source: reason.source.section
      ? `${reason.source.document} · ${reason.source.section}`
      : reason.source.document,
  }));

  const sources: { text: string; url: string | null }[] = [];
  result.reasons.forEach((reason, index) => {
    const text = reasons[index].source;
    if (!sources.some((source) => source.text === text)) {
      sources.push({ text, url: reason.source.url ?? null });
    }
  });

  const matched = unique(result.reasons.flatMap((reason) => reason.mention_ids ?? []))
    .flatMap((id): WhyMention[] => {
      const mention = mentionById.get(id);
      // An uncertainty reason names the unrecognised mention too; it is listed under "Tanınmayan", never as matched.
      if (!mention || !mention.match.concept_id) {
        return [];
      }
      const concept = mention.match.concept_name_tr ?? null;
      const sameAsText = concept !== null
        && concept.toLocaleLowerCase('tr-TR') === mention.raw.toLocaleLowerCase('tr-TR');
      return [{
        id,
        text: mention.raw,
        concept: concept === null || sameAsText ? null : concept,
        allergenGroup: mention.allergen_group ?? null,
      }];
    });

  const unknown = (result.unknown_mentions ?? []).flatMap((id) => {
    const mention = mentionById.get(id);
    return mention ? [mention.raw] : [];
  });

  const missingInputs = (result.missing_inputs ?? []).map((id) => {
    const field = NUTRITION_FIELDS.find(({ key }) => key === id);
    return field ? t(`nutrition.${field.key}`) : id;
  });

  const research = (result.evidence ?? []).map((record): WhyResearch => ({
    source: record.source,
    relation: allowedText(record.relation),
    version: record.source_version ?? null,
    url: record.url ?? null,
  }));

  return {
    status: 'content',
    name,
    outcome: result.outcome,
    label,
    accessibilityLabel: `${name}, ${label}`,
    reasons,
    sources,
    matched,
    unknown,
    coverageNote: coverageNoteText(result.coverage.note_tr),
    missingInputs,
    research,
  };
}

export function unknownMentionTexts(response: AnalysisResponse | null): string[] {
  if (!response) {
    return [];
  }
  const ids = new Set(response.results.flatMap((result) => result.unknown_mentions ?? []));
  return unique(response.mentions.filter((mention) => ids.has(mention.id)).map((mention) => mention.raw));
}
