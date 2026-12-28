import type { AnalysisResponse, Outcome } from '../../api/types';
import type { Product } from '../pantry/pantryStore';
import { wholePhrase } from '../results/marks';
import { mentionName, OUTCOME_SEVERITY } from '../results/outcomeExplanation';

export interface WordSource {
  document: string;
  section: string | null;
  url: string | null;
}

/** A word on a label that a rule relied on. */
export interface CitedWord {
  conditionId: string;
  /** Same for every spelling of one thing. */
  concept: string;
  name: string;
  raw: string;
  mayContain: boolean;
  outcome: Outcome;
  source: WordSource;
}

export interface NotebookWord {
  concept: string;
  name: string;
  /** Other ways it was read on the labels. */
  spellings: string[];
  products: Product[];
  /** Only ever seen in an "içerebilir" warning. */
  traceOnly: boolean;
  outcome: Outcome;
  source: WordSource;
}

const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase('tr-TR').replace(/\s+/gu, ' ').trim();

/** "Yulaf ezmesi %25": how much is in one product is no part of the name. */
const withoutShare = (text: string) => text.replace(/\(?(?:%\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*%)\)?/gu, ' ').replace(/\s+/gu, ' ').trim();

/**
 * The words come from the service's answer, through the mentions its rules cite. The app keeps no list of its own, so a
 * new rule or condition fills the notebook without an update.
 */
export function citedWords({ mentions, results }: Pick<AnalysisResponse, 'mentions' | 'results'>): CitedWord[] {
  const byId = new Map(mentions.map((mention) => [mention.id, mention]));
  return results.flatMap(({ condition_id: conditionId, reasons }) => reasons.flatMap(({ mention_ids, outcome, rule_id, source }) => (
    rule_id === '-' ? [] : (mention_ids ?? []).flatMap((id): CitedWord[] => {
      const mention = byId.get(id);
      const name = mention && withoutShare(mentionName(mention) ?? '');
      return mention && name ? [{
        conditionId,
        concept: mention.match.concept_id || fold(name),
        name,
        raw: withoutShare(mention.raw),
        mayContain: mention.kind === 'may_contain',
        outcome,
        source: { document: source.document, section: source.section ?? null, url: source.url ?? null },
      }] : [];
    })
  )));
}

export function buildNotebook(
  products: readonly Product[],
  conditions: readonly string[],
  words: (product: Product) => readonly CitedWord[],
): { conditionId: string; words: NotebookWord[] }[] {
  const found = products.map((product) => ({ product, words: words(product) }));
  return conditions.map((conditionId) => {
    const pages = new Map<string, NotebookWord>();
    for (const { product, words: cited } of found) {
      for (const word of cited.filter((item) => item.conditionId === conditionId)) {
        const page = pages.get(word.concept) ?? {
          concept: word.concept, name: word.name, spellings: [], products: [], traceOnly: true, outcome: word.outcome, source: word.source,
        };
        if (!page.products.includes(product)) page.products.push(product);
        if (![page.name, ...page.spellings].some((known) => fold(known) === fold(word.raw))) page.spellings.push(word.raw);
        page.traceOnly &&= word.mayContain;
        if (OUTCOME_SEVERITY[word.outcome] < OUTCOME_SEVERITY[page.outcome]) {
          page.outcome = word.outcome;
          page.source = word.source;
        }
        pages.set(word.concept, page);
      }
    }
    return {
      conditionId,
      words: [...pages.values()].sort((a, b) => b.products.length - a.products.length || a.name.localeCompare(b.name, 'tr')),
    };
  });
}

const AROUND = 12;

/**
 * The piece of the label the word was read from. Null when it is not there as a whole word, or more than once: the
 * service does not say which place it meant, and showing the wrong one would blame another ingredient.
 */
export function snippet(text: string, word: string): { before: string; word: string; after: string } | null {
  const label = text.normalize('NFC').replace(/\s+/gu, ' ');
  const folded = label.toLocaleLowerCase('tr-TR');
  const wanted = fold(word);
  const start = folded.length === label.length ? wholePhrase(folded, wanted) : -1;
  if (start < 0 || wholePhrase(folded, wanted, start + 1) >= 0) return null;
  const end = start + wanted.length;
  return {
    before: (start > AROUND ? '…' : '') + label.slice(Math.max(0, start - AROUND), start),
    word: label.slice(start, end),
    after: label.slice(end, end + AROUND) + (label.length > end + AROUND ? '…' : ''),
  };
}
