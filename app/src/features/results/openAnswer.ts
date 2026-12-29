import type { AnalysisResponse, ConditionResult, WordMeaning } from '../../api/types';
import { hasTranslation, t } from '../../i18n';
import { displayText } from '../../i18n/displayText';
import type { Person } from '../../state/people';
import { type Label, lowAmount, mentionName, nothingKnown, OUTCOME_SEVERITY, type ShownResult, unverifiedCauses } from './outcomeExplanation';
import { isAsking, isUncertain, meaningOf, uncertainWords } from './wordStore';

type Mentions = AnalysisResponse['mentions'];
type Source = NonNullable<WordMeaning['sources']>[number];

/** What a "Doğrulanamadı" can still tell: said large, with the outcome itself right under it. The outcome never changes here. */
export interface OpenAnswer {
  /** `absent`: every word of the list is accounted for and none of them is it. */
  kind: 'absent' | 'possible' | 'low' | 'asking' | 'open';
  headline: string;
  /** What was looked for on the list. */
  food: string | null;
  /** For a badge under a name. */
  brief: string;
  /** Replaces the sentence under the headline. */
  line: string | null;
  /** The words a language model placed, so the reader can be told. */
  placed: string[];
}

/** What to look for on the list, for conditions where its absence there means something. */
const SOURCE: Record<string, Source> = {
  colyak: 'gluten', laktoz_intoleransi: 'milk', sut_alerjisi: 'milk', yumurta_alerjisi: 'egg', yer_fistigi_alerjisi: 'peanut',
  soya_alerjisi: 'soy', sert_kabuklu_alerjisi: 'tree_nut', balik_alerjisi: 'fish', kabuklu_alerjisi: 'crustacean',
  yumusakca_alerjisi: 'mollusc', susam_alerjisi: 'sesame', hardal_alerjisi: 'mustard', kereviz_alerjisi: 'celery',
  aci_bakla_alerjisi: 'lupin', sulfit_hassasiyeti: 'sulphite',
};

/** The language model gives no code for it, so here our own list has to settle every word. */
const OWN_LIST_ONLY = 'fenilketonuri';

function soughtFood(condition: string): string {
  if (condition === OWN_LIST_ONLY) return t('open.aspartame');
  if (condition === 'colyak') return t('open.gluten');
  if (condition === 'laktoz_intoleransi') return t('condition.short.sut_alerjisi');
  const key = `condition.short.${condition}`;
  return hasTranslation(key) ? t(key) : '';
}

function absentLine(result: ShownResult): string {
  const own = `open.absentLine.${result.condition_id}`;
  // "Glutensiz" stands on the pack, though something else kept the result open.
  const claimed = result.claimed || result.reasons.some(({ rule_type }) => rule_type === 'claim');
  const line = hasTranslation(own) && !claimed ? t(own) : t('open.absentLine');
  return result.partial === 'record' ? `${t('open.fromRecord')} ${line}` : line;
}

/** The list itself is looked through. Our dictionary settles most words; the rest only count when their meaning is known. */
function fromList(result: ShownResult, mentions: Mentions): OpenAnswer | null {
  const source = SOURCE[result.condition_id];
  const food = soughtFood(result.condition_id);
  // Lines of the photo are missing, or nothing was recognised: "listede yok" would rest on what nobody read.
  if ((!source && result.condition_id !== OWN_LIST_ONLY) || result.partial === 'photo' || nothingKnown(mentions) || mentions.length === 0) return null;
  const words = uncertainWords(mentions);
  // The service names something unread that is not among the words here.
  const named = (result.unknown_mentions ?? []).every((id) => mentions.some((mention) => mention.id === id && isUncertain(mention)));
  if (!named) return null;
  // Recognised, no rule fired, and yet it can come from it: "beyaz çikolata" for milk.
  const known = source && mentions.find((mention) => !isUncertain(mention) && mention.match.method !== 'function_label' && mention.match.possible_sources?.includes(source));
  const suspect = known ? known.raw.replace(/\s+/gu, ' ').trim() : source && words.find((word) => meaningOf(word)?.sources?.includes(source));
  if (suspect) {
    // What was read may hold a word that must not stand in an answer.
    const shown = displayText(suspect);
    const line = t('open.possibleLine', { word: shown ? `“${shown}”` : t('open.oneWord'), food: food.toLocaleLowerCase('tr-TR') });
    return { kind: 'possible', headline: t('open.possible', { food }), brief: t('open.possible', { food }), line, food, placed: known ? [] : [suspect] };
  }
  const placed = source ? words.filter((word) => meaningOf(word)?.sources) : [];
  if (placed.length === words.length) {
    return { kind: 'absent', headline: t('open.absent', { food }), brief: t('open.absentShort'), line: absentLine(result), food, placed };
  }
  if (source && isAsking(words)) return { kind: 'asking', headline: t('open.asking'), brief: t('open.askingShort'), line: t('open.askingLine'), food, placed: [] };
  return { kind: 'open', headline: t('open.unread'), brief: t('open.unreadShort'), line: null, food, placed: [] };
}

export function openAnswer(result: ConditionResult, mentions: Mentions, label: Label): OpenAnswer | null {
  if (result.outcome !== 'UNVERIFIED') return null;
  const low = lowAmount(result, mentions);
  if (low) {
    const headline = t(`results.low.${low.what}`, { amount: low.amount });
    return { kind: 'low', headline, brief: t(`open.low.${low.what}`), line: null, food: null, placed: [] };
  }
  const open = (headline: string, brief = headline, line: string | null = null): OpenAnswer => ({ kind: 'open', headline, brief, line, food: null, placed: [] });
  const [cause] = unverifiedCauses(result, mentions);
  switch (cause.kind) {
    case 'missing_inputs': {
      const headline = t('short.missing', { field: label(cause.items[0] === 'sodium_g' ? 'salt_g' : cause.items[0]) });
      return open(headline.charAt(0).toLocaleUpperCase('tr-TR') + headline.slice(1));
    }
    case 'name_only':
      return open(t('open.nameOnly'), t('open.nameOnlyShort'));
    case 'water':
      return open(t('open.water'), t('open.water'), t('open.waterLine'));
    case 'unread_lines':
      return open(t('open.unread'), t('open.unreadShort'));
    case 'other': {
      if (cause.reason?.rule_type === 'default') return fromList(result, mentions);
      if (cause.reason?.rule_type !== 'presence') return null;
      const [name] = mentions.filter(({ id }) => cause.reason?.mention_ids?.includes(id)).flatMap((mention) => (isUncertain(mention) ? [] : mentionName(mention) ?? []));
      return name ? open(t('open.found', { name: name.charAt(0).toLocaleUpperCase('tr-TR') + name.slice(1) })) : null;
    }
    case 'unknown_mentions':
    case 'record_only':
      return fromList(result, mentions);
    default:
      return null;
  }
}

/** The least settled first: "Süt listede yok" must not stand above a condition with something still open. What is named on
 * the list weighs more than a number the answer does not rest on. */
const ORDER = { possible: 0, open: 1, asking: 2, absent: 3, low: 4 } as const;
export const openOrder = (answer: OpenAnswer | null) => (answer ? ORDER[answer.kind] : 1);

/** For a person or a product: what is least settled speaks for all of them. Null while something stronger was found. */
export function worstOpen(results: readonly ConditionResult[], mentions: Mentions, label: Label): OpenAnswer | null {
  if (results.length === 0 || results.some(({ outcome }) => OUTCOME_SEVERITY[outcome] < OUTCOME_SEVERITY.UNVERIFIED)) return null;
  const open = results.filter(({ outcome }) => outcome === 'UNVERIFIED').map((result) => openAnswer(result, mentions, label));
  const [worst] = [...open].sort((a, b) => openOrder(a) - openOrder(b));
  return worst ?? null;
}

export const resultsOf = ({ conditions }: Pick<Person, 'conditions'>, results: readonly ConditionResult[]) => (
  results.filter(({ condition_id }) => conditions.includes(condition_id)));
