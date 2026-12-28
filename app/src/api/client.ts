import type { AnalysisRequest, AnalysisResponse, CatalogueResponse, PacksRequest, ReadPack, ConditionsResponse, KnownProduct, ProductsRequest, WordMeaning } from './types';

export interface ApiClient {
  /** True for the mock client: its answers are recorded examples, not an analysis of the text the user entered. */
  readonly recordedExample?: boolean;
  /** True when the server runs on the test rule table: a demo, its results are not product results. */
  readonly testRules?: boolean;
  listConditions(): Promise<ConditionsResponse>;
  createAnalysis(body: AnalysisRequest): Promise<AnalysisResponse>;
  /** Which product has this barcode, or these words on its front. The best guess first; empty when nobody knows it. */
  findProducts?(question: ProductsRequest): Promise<KnownProduct[]>;
  /** Names of all products we know, so the phone can recognise a front by itself. */
  getCatalogue?(): Promise<CatalogueResponse>;
  /** What a language model reads on photos of a pack nobody knows; null when they show no product. */
  readPack?(request: PacksRequest): Promise<ReadPack | null>;
  /** What unread words mean. The request holds the words and nothing else. */
  explainWords?(words: readonly string[]): Promise<WordMeaning[]>;
}
