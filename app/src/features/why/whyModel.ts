import type { AnalysisResponse, ConditionInfo, ConditionResult, Outcome } from '../../api/types';
import { hasTranslation, t } from '../../i18n';
import { displaySentence, displayText } from '../../i18n/displayText';
import { openLines } from './openLines';
import { nutrientLabel } from '../review/reviewModel';
import { additionalMissingNutrition, cardLine, fullReason, mentionName, plainReason, uncertaintyLines } from '../results/outcomeExplanation';
import { openAnswer } from '../results/openAnswer';
import { coverageNoteText, limitNote, resultConditionName } from '../results/resultsModel';

type Reason = ConditionResult['reasons'][number];

export interface WhyMention {
  id: string;
  text: string;
  concept: string | null;
  allergenGroup: string | null;
}

interface WhyLink {
  url: string | null;
}

interface WhySource extends WhyLink {
  title: string;
  section: string | null;
  teamDecision: boolean;
  rules: { id: string | null; version: string | null }[];
}

interface WhyResearch extends WhyLink {
  source: string | null;
  relation: string | null;
  version: string | null;
}

export type WhyView = { status: 'missing' } | {
  status: 'content';
  name: string;
  outcome: Outcome;
  /** Said large, with the outcome under it. */
  headline: string | null;
  absent: boolean;
  /** The words a language model placed; the reader is told. */
  placed: string[];
  accessibilityLabel: string;
  summary: string | null;
  reasons: string[];
  /** The rule table's own sentences, for "Kural özeti". */
  fullReasons: string[];
  otherReasons: { text: string; outcome: Outcome }[];
  missingNutrition: ReturnType<typeof additionalMissingNutrition>;
  limitNote: string | null;
  /** The nutrient this result still waits for. */
  neededField: string | null;
  hasUncertainty: boolean;
  sources: WhySource[];
  matched: WhyMention[];
  unknown: string[];
  /** What would settle an unverified result. */
  asking: string[];
  coverageNote: string;
  research: WhyResearch[];
};

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

export function webUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

export function sourceTitle(document: string): string {
  const key = `source.${document}`;
  if (hasTranslation(key)) return t(key);
  // Unmapped registry identifiers have no user-facing title in the API.
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;
  return (!slug.test(document) && displayText(document)) || t('source.fallback');
}

function ruleSources(reasons: readonly Reason[]): WhySource[] {
  const sources = new Map<string, WhySource>();
  for (const { rule_id, rule_version, source } of reasons) {
    if (rule_id === '-') continue;
    const key = JSON.stringify([source.document, source.section ?? null, source.source_type ?? null, source.url ?? null]);
    let entry = sources.get(key);
    if (!entry) {
      entry = {
        // The registry holds its own English title for our decisions; every other document keeps its official name.
        title: source.document.startsWith('NutriScan internal') ? t('source.ekip-karari') : sourceTitle(source.document),
        section: displayText(source.section),
        teamDecision: source.source_type === 'team_decision',
        url: webUrl(source.url),
        rules: [],
      };
      sources.set(key, entry);
    }
    const rule = { id: displayText(rule_id), version: displayText(rule_version) };
    if (!entry.rules.some(({ id, version }) => id === rule.id && version === rule.version)) {
      entry.rules.push(rule);
    }
  }
  return [...sources.values()];
}

function mentionText(mention?: AnalysisResponse['mentions'][number]): string | null {
  return displayText(mention?.raw);
}

export function viewFromWhy(
  response: AnalysisResponse | null,
  conditionId: string,
  catalog: readonly ConditionInfo[],
  /** Names from an earlier start, for when the list of conditions could not be fetched. */
  remembered: Readonly<Record<string, string>> = {},
): WhyView {
  const result = response?.results.find((row) => row.condition_id === conditionId);
  if (!response || !result) return { status: 'missing' };

  const condition = catalog.find((row) => row.condition_id === conditionId);
  const name = resultConditionName(condition?.name_tr ?? remembered[conditionId]);
  const label = t(`outcome.${result.outcome}`);
  const mentionById = new Map(response.mentions.map((mention) => [mention.id, mention]));
  const nutrient = (id: string) => nutrientLabel(id, true);
  const hasUncertainty = result.reasons.some(({ rule_id }) => rule_id === '-');
  const inferred = uncertaintyLines(result, response.mentions, nutrient);
  const summary = result.reasons.length > 0 || inferred.length > 0
    ? cardLine(result, response.mentions, nutrient).text
    : null;
  const reasons = unique(inferred);
  const fullReasons: string[] = [];
  const otherReasons = new Map<string, { text: string; outcome: Outcome }>();
  for (const reason of result.reasons) {
    const detail = fullReason(reason);
    if (!detail) continue;
    if (reason.outcome === result.outcome) {
      fullReasons.push(detail);
      // The missing number is already named, and asked for, in its own line.
      const plain = reason.rule_type === 'missing_data' ? null : plainReason(result, reason, response.mentions);
      if (plain && !reasons.includes(plain)) reasons.push(plain);
    } else {
      otherReasons.set(JSON.stringify([reason.outcome, detail]), { text: detail, outcome: reason.outcome });
    }
  }
  if (!reasons.length && hasUncertainty && summary) reasons.push(summary);
  const summarySentence = summary && displaySentence(summary);
  const summaryInReasons = reasons.some((reason) => displaySentence(reason) === summarySentence);

  const open = openAnswer(result, response.mentions, nutrient);
  const missingNutrition = additionalMissingNutrition(result, nutrient);
  const action = missingNutrition?.action ?? cardLine(result, response.mentions, nutrient).action;

  const matched = unique(result.reasons.flatMap((reason) => reason.mention_ids ?? []))
    .flatMap((id): WhyMention[] => {
      const mention = mentionById.get(id);
      const text = mention ? mentionName(mention) : null;
      if (!mention?.match.concept_id || !text) return [];
      // The name behind an E number. The right spelling of a misread word is in the list of ingredients.
      const concept = mention.match.method === 'e_code' ? displayText(mention.match.concept_name_tr) : null;
      const sameAsText = concept?.toLocaleLowerCase('tr-TR') === text.toLocaleLowerCase('tr-TR');
      return [{
        id,
        text,
        concept: sameAsText ? null : concept,
        allergenGroup: displayText(mention.allergen_group),
      }];
    });

  const unknown = unique((result.unknown_mentions ?? []).flatMap((id) => {
    const text = mentionText(mentionById.get(id));
    return text ? [text] : [];
  }));

  return {
    status: 'content',
    name,
    outcome: result.outcome,
    headline: open?.headline ?? null,
    absent: open?.kind === 'absent',
    placed: (open?.placed ?? []).flatMap((word) => displayText(word) ?? []),
    accessibilityLabel: [name, open?.headline, label].filter(Boolean).join(', '),
    summary: open?.kind === 'possible' || (open?.kind === 'absent' && !result.reasons.length) ? open.line : summaryInReasons ? null : summary,
    reasons,
    fullReasons: unique(fullReasons),
    otherReasons: [...otherReasons.values()],
    missingNutrition,
    limitNote: limitNote(result),
    neededField: action?.kind === 'add_nutrient' ? action.field : null,
    hasUncertainty,
    sources: ruleSources(result.reasons),
    matched,
    unknown,
    asking: openLines(result, response.mentions, open?.kind === 'absent'),
    coverageNote: coverageNoteText(result.coverage.note_tr || condition?.coverage_note_tr || ''),
    research: (result.evidence ?? []).map((record) => ({
      source: displayText(record.source),
      relation: displayText(record.relation),
      version: displayText(record.source_version),
      url: webUrl(record.url),
    })),
  };
}

export function unknownMentionTexts(response: AnalysisResponse | null): string[] {
  if (!response) return [];
  const ids = new Set(response.results.flatMap((result) => result.unknown_mentions ?? []));
  return unique(response.mentions.flatMap((mention) => {
    const text = ids.has(mention.id) ? mentionText(mention) : null;
    return text ? [text] : [];
  }));
}
