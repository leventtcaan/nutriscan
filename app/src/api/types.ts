import type { components, operations } from './schema';

export type ConditionInfo = components['schemas']['ConditionInfo'];
export type ConditionsResponse = operations['listConditions']['responses'][200]['content']['application/json'];
export type AnalysisRequest = components['schemas']['AnalysisRequest'];
export type AnalysisResponse = components['schemas']['AnalysisResponse'];
export type ConditionResult = components['schemas']['ConditionResult'];
export type Outcome = components['schemas']['Outcome'];
export type Problem = components['schemas']['Problem'];
