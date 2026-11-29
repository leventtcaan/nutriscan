import type { AnalysisRequest, AnalysisResponse, ConditionsResponse } from './types';

export interface ApiClient {
  /** True for the mock client: its answers are recorded examples, not an analysis of the text the user entered. */
  readonly recordedExample?: boolean;
  /** True when the server runs on the test rule table: a demo, its results are not product results. */
  readonly testRules?: boolean;
  listConditions(): Promise<ConditionsResponse>;
  createAnalysis(body: AnalysisRequest): Promise<AnalysisResponse>;
}
