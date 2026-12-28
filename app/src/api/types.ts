import type { components, operations } from './schema';

export type ConditionInfo = components['schemas']['ConditionInfo'];
export type ConditionsResponse = operations['listConditions']['responses'][200]['content']['application/json'];
export type AnalysisRequest = components['schemas']['AnalysisRequest'];
export type AnalysisResponse = components['schemas']['AnalysisResponse'];
export type ConditionResult = components['schemas']['ConditionResult'];
export type Outcome = components['schemas']['Outcome'];
export type WordMeaning = components['schemas']['WordMeaning'];
export type CatalogueResponse = components['schemas']['CatalogueResponse'];
export type KnownProduct = components['schemas']['KnownProduct'];
export type ProductsRequest = components['schemas']['ProductsRequest'];
export type Problem = components['schemas']['Problem'];
