import type { components, operations } from './schema';

export type ConditionInfo = components['schemas']['ConditionInfo'];
export type ConditionsResponse = operations['listConditions']['responses'][200]['content']['application/json'];
export type AnalysisRequest = components['schemas']['AnalysisRequest'];
export type AnalysisResponse = components['schemas']['AnalysisResponse'];
export type ConditionResult = components['schemas']['ConditionResult'];
export type Outcome = components['schemas']['Outcome'];
export type WordMeaning = components['schemas']['WordMeaning'];
export type CatalogueResponse = components['schemas']['CatalogueResponse'];
/** As read from a photo; without a barcode when none was seen. */
export type ReadPack = components['schemas']['KnownProduct'];
export type ListsRequest = components['schemas']['ListsRequest'];
export type PacksRequest = components['schemas']['PacksRequest'];
export type KnownProduct = Omit<ReadPack, 'barcode'> & { barcode: string };
export type ProductsRequest = components['schemas']['ProductsRequest'];
export type Problem = components['schemas']['Problem'];
