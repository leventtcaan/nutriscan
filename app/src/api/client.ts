import type { AnalysisRequest, AnalysisResponse, ConditionsResponse } from './types';

export interface ApiClient {
  listConditions(): Promise<ConditionsResponse>;
  createAnalysis(body: AnalysisRequest): Promise<AnalysisResponse>;
}
