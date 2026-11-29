import type { AnalysisRequest, AnalysisResponse, ConditionsResponse } from './types';

export interface ApiClient {
  /** True for the mock client: its answers are recorded examples, not an analysis of the text the user entered. */
  readonly recordedExample?: boolean;
  listConditions(): Promise<ConditionsResponse>;
  createAnalysis(body: AnalysisRequest): Promise<AnalysisResponse>;
}
