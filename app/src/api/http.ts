import { noteReach } from './reach';
import type { ApiClient } from './client';
import { ApiError } from './errors';
import type { AnalysisRequest, AnalysisResponse, CatalogueResponse, ReadPack, ConditionsResponse, KnownProduct, Problem, WordMeaning } from './types';

interface HttpClientOptions {
  baseUrl: string;
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  testRules?: boolean;
}

const OUTCOMES: readonly string[] = ['NOT_SUITABLE', 'CAUTION', 'UNVERIFIED', 'NO_ISSUE_FOUND'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isOutcome(value: unknown): boolean {
  return typeof value === 'string' && OUTCOMES.includes(value);
}

/** Absent, or an array of strings. */
function isOptionalStrings(value: unknown): boolean {
  return value === undefined || (Array.isArray(value) && value.every((item) => typeof item === 'string'));
}

// Every field the result and "Neden?" screens read is checked here, so a malformed answer is an error, never a crash
// or a partly drawn result.
function isReason(value: unknown): boolean {
  return isRecord(value) && typeof value.rule_id === 'string' && isOutcome(value.outcome) &&
    typeof value.detail === 'string' && isOptionalStrings(value.mention_ids) &&
    isRecord(value.source) && typeof value.source.document === 'string';
}

function isMention(value: unknown): boolean {
  return isRecord(value) && typeof value.id === 'string' && typeof value.raw === 'string' && isRecord(value.match);
}

function isConditionResult(value: unknown): boolean {
  return isRecord(value) &&
    typeof value.condition_id === 'string' &&
    isOutcome(value.outcome) &&
    Array.isArray(value.reasons) && value.reasons.every(isReason) &&
    isOptionalStrings(value.missing_inputs) && isOptionalStrings(value.unknown_mentions) &&
    (value.evidence === undefined || (Array.isArray(value.evidence) && value.evidence.every(isRecord))) &&
    isRecord(value.coverage) && typeof value.coverage.note_tr === 'string' &&
    typeof value.coverage.active_rules === 'number';
}

/** The answer must match the contract and cover exactly the requested conditions: no missing, extra or repeated one. */
function isAnalysisResponse(value: unknown, requested: readonly string[]): value is AnalysisResponse {
  if (!isRecord(value) || typeof value.request_id !== 'string' ||
    !Array.isArray(value.mentions) || !value.mentions.every(isMention) || !Array.isArray(value.results) ||
    !value.results.every(isConditionResult)) {
    return false;
  }
  const ids = (value.results as { condition_id: string }[]).map((result) => result.condition_id);
  // An empty list is the "nothing to show" state of the result screen, never a result.
  if (ids.length === 0) {
    return true;
  }
  return ids.length === requested.length && new Set(ids).size === ids.length &&
    requested.every((id) => ids.includes(id));
}

/** Photos go up slowly on a shop's network, and reading them takes a few seconds. */
const READING_MS = 30_000;

/** The contract's limit for one request; a family can have more between them. */
export const MAX_CONDITIONS = 10;

/** The parts carry the same text, so their mentions match and only the results differ. */
function joinAnswers(answers: AnalysisResponse[]): AnalysisResponse {
  const [{ explanation: _, ...first }] = answers;
  const identity = ({ versions, mentions }: AnalysisResponse) => JSON.stringify([versions, mentions.map(({ id, raw }) => [id, raw])]);
  const results = answers.flatMap((answer) => answer.results);
  if (answers.some((answer) => answer.results.length === 0 || identity(answer) !== identity(answers[0]))) {
    throw new ApiError('invalid_response', 'The parts of the analysis do not belong together.');
  }
  return { ...first, results };
}

function parseRetryAfter(value: string | null): number | undefined {
  return value !== null && /^\d+$/.test(value.trim()) ? Number(value.trim()) : undefined;
}

function isProblem(value: unknown): value is Problem {
  return (
    typeof value === 'object' && value !== null &&
    'type' in value && typeof value.type === 'string' &&
    'title' in value && typeof value.title === 'string' &&
    'status' in value && typeof value.status === 'number' &&
    (!('detail' in value) || typeof value.detail === 'string') &&
    (!('instance' in value) || typeof value.instance === 'string')
  );
}

function isWordMeanings(value: unknown, asked: readonly string[]): value is { words: WordMeaning[] } {
  return isRecord(value) && Array.isArray(value.words) && value.words.length === asked.length &&
    value.words.every((row: unknown, index) => isRecord(row) && row.word === asked[index] && typeof row.known === 'boolean' &&
      [row.language_tr, row.name_tr, row.what_tr].every((text) => text === undefined || typeof text === 'string'));
}

const isTextOrNull = (value: unknown) => value === null || typeof value === 'string';

function isProduct(row: unknown): row is ReadPack {
  return isRecord(row) && isTextOrNull(row.barcode) && isTextOrNull(row.name) && isTextOrNull(row.brand) && isTextOrNull(row.ingredients_text) &&
    isRecord(row.label) && typeof row.label.seen_on === 'string' && !Number.isNaN(Date.parse(row.label.seen_on)) && isTextOrNull(row.label.url);
}

function isProducts(value: unknown): value is { products: KnownProduct[] } {
  return isRecord(value) && Array.isArray(value.products) && value.products.every((row: unknown) => isProduct(row) && row.barcode !== null);
}

function isCatalogue(value: unknown): value is CatalogueResponse {
  return isRecord(value) && Array.isArray(value.foods) && value.foods.every((word) => typeof word === 'string') &&
    Array.isArray(value.products) && value.products.every((row: unknown) => Array.isArray(row) && row.length === 3 &&
      typeof row[0] === 'string' && isTextOrNull(row[1]) && isTextOrNull(row[2]));
}

function isConditionsResponse(value: unknown): value is ConditionsResponse {
  if (typeof value !== 'object' || value === null || !('conditions' in value) || !Array.isArray(value.conditions)) {
    return false;
  }
  return value.conditions.every((row: unknown) => (
    typeof row === 'object' && row !== null &&
    'condition_id' in row && typeof row.condition_id === 'string' &&
    'name_tr' in row && typeof row.name_tr === 'string' &&
    'active_rules' in row && typeof row.active_rules === 'number' &&
    'coverage_note_tr' in row && typeof row.coverage_note_tr === 'string'
  ));
}

export function createHttpClient({ baseUrl, fetchImpl = fetch, timeoutMs = 10000, testRules }: HttpClientOptions): ApiClient {
  const base = baseUrl.replace(/\/+$/, '');

  async function readResponse<T>(url: string, init: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetchImpl(url, init);
      noteReach(true);
    } catch {
      noteReach(false);
      throw new ApiError('network', 'Network request failed.');
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      if (response.ok) {
        throw new ApiError('invalid_response', 'The response body is not JSON.');
      }
    }

    if (!response.ok) {
      throw new ApiError('http', 'The server returned an HTTP error.', {
        status: response.status,
        problem: isProblem(body) ? body : undefined,
        retryAfterSeconds: parseRetryAfter(response.headers.get('retry-after')),
      });
    }

    return body as T;
  }

  async function request<T>(path: string, init: RequestInit, patience = timeoutMs): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        noteReach(false);
        reject(new ApiError('timeout', 'The request timed out.'));
        controller.abort();
      }, patience);
    });

    try {
      return await Promise.race([
        readResponse<T>(`${base}${path}`, { ...init, signal: controller.signal }),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    testRules,
    listConditions: async () => {
      const body = await request<unknown>('/v1/conditions', {
        method: 'GET',
        headers: { accept: 'application/json' },
      });
      if (!isConditionsResponse(body)) {
        throw new ApiError('invalid_response', 'The condition list does not match the contract.');
      }
      return body;
    },
    createAnalysis: async (body) => {
      const parts: string[][] = [];
      for (let start = 0; start < body.conditions.length; start += MAX_CONDITIONS) {
        parts.push(body.conditions.slice(start, start + MAX_CONDITIONS));
      }
      // All or nothing: half an answer would look like a complete one.
      const answers = await Promise.all((parts.length > 0 ? parts : [[]]).map((conditions) => analyze({ ...body, conditions })));
      return answers.length === 1 ? answers[0] : joinAnswers(answers);
    },
    findProducts: async (question) => {
      const body = await request<unknown>('/v1/products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(question),
      });
      if (!isProducts(body)) {
        throw new ApiError('invalid_response', 'The products do not match the contract.');
      }
      return body.products;
    },
    getCatalogue: async () => {
      const body = await request<unknown>('/v1/catalogue', { headers: { accept: 'application/json' } });
      if (!isCatalogue(body)) {
        throw new ApiError('invalid_response', 'The catalogue does not match the contract.');
      }
      return body;
    },
    readPack: (question) => askPack('/v1/packs', question),
    findList: (product) => askPack('/v1/lists', product),
    explainWords: async (words) => {
      const body = await request<unknown>('/v1/words', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ words }),
      });
      if (!isWordMeanings(body, words)) {
        throw new ApiError('invalid_response', 'The word meanings do not match the contract or the request.');
      }
      return body.words;
    },
  };

  /** Both ask somebody else, who needs a few seconds. */
  async function askPack(path: string, question: object): Promise<ReadPack | null> {
    const body = await request<unknown>(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(question),
    }, READING_MS);
    if (!isRecord(body) || (body.product !== null && !isProduct(body.product))) {
      throw new ApiError('invalid_response', 'The pack does not match the contract.');
    }
    return body.product;
  }

  async function analyze(body: AnalysisRequest): Promise<AnalysisResponse> {
    const answer = await request<unknown>('/v1/analyses', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    });
    if (!isAnalysisResponse(answer, body.conditions)) {
      throw new ApiError('invalid_response', 'The analysis does not match the contract or the request.');
    }
    return answer;
  }
}
