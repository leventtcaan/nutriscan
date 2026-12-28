import type { AnalysisResponse, ConditionInfo, ConditionResult, Outcome } from '../../api/types';
import { hasTranslation, t } from '../../i18n';
import { displaySentence, displayText } from '../../i18n/displayText';
import { canAsk, openLines } from '../ask/askText';
import { nutrientLabel } from '../review/reviewModel';
import { additionalMissingNutrition, cardLine, fullReason, mentionName, plainReason, uncertaintyLines } from '../results/outcomeExplanation';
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
  /** What would settle an unverified result; null when nobody could be asked. */
  asking: string[] | null;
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
        title: sourceTitle(source.document),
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
): WhyView {
  const result = response?.results.find((row) => row.condition_id === conditionId);
  if (!response || !result) return { status: 'missing' };

  const condition = catalog.find((row) => row.condition_id === conditionId);
  const name = resultConditionName(condition?.name_tr);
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

  const missingNutrition = additionalMissingNutrition(result, nutrient);
  const action = missingNutrition?.action ?? cardLine(result, response.mentions, nutrient).action;

  const matched = unique(result.reasons.flatMap((reason) => reason.mention_ids ?? []))
    .flatMap((id): WhyMention[] => {
      const mention = mentionById.get(id);
      const text = mentionText(mention);
      if (!mention?.match.concept_id || !text) return [];
      // What the word was recognised as: the right spelling of a misread one, the name behind an E number.
      const concept = mention.match.method === 'e_code' ? displayText(mention.match.concept_name_tr) : mentionName(mention);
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
    accessibilityLabel: `${name}, ${label}`,
    summary: summaryInReasons ? null : summary,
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
    asking: canAsk(result) ? openLines(result, response.mentions) : null,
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
