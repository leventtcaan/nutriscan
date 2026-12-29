import { reached } from '../src/api/reach';
import { createHttpClient } from '../src/api/http';
import { ApiError } from '../src/api/errors';

function jsonResponse(status: number, body: unknown, contentType = 'application/json') {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': contentType } });
}

describe('HTTP API client', () => {
  it('GETs /v1/conditions under the base URL (trailing slash tolerated)', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, { versions: {}, conditions: [] }));
    const client = createHttpClient({ baseUrl: 'http://localhost:8000/', fetchImpl });
    await client.listConditions();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://localhost:8000/v1/conditions');
    expect((init?.method ?? 'GET').toUpperCase()).toBe('GET');
  });

  it('POSTs the analysis request as JSON', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, { request_id: 'x', versions: {}, mentions: [], results: [] }));
    const client = createHttpClient({ baseUrl: 'http://localhost:8000', fetchImpl });
    const body = { ingredients_text: 'şeker', conditions: ['colyak'] };
    await client.createAnalysis(body);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://localhost:8000/v1/analyses');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(body);
    expect(new Headers(init.headers).get('content-type')).toContain('application/json');
  });

  it('maps an RFC 9457 problem response to an http ApiError with status and problem', async () => {
    const problem = { type: 'about:blank', title: 'Too Many Requests', status: 429 };
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(429, problem, 'application/problem+json'));
    const client = createHttpClient({ baseUrl: 'http://x', fetchImpl });
    const err = await client.listConditions().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ kind: 'http', status: 429, problem });
  });

  it('maps a fetch rejection to a network ApiError', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    const client = createHttpClient({ baseUrl: 'http://x', fetchImpl });
    await expect(client.listConditions()).rejects.toMatchObject({ kind: 'network' });
  });

  it('aborts after timeoutMs and reports a timeout ApiError', async () => {
    const fetchImpl = jest.fn((_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      }),
    );
    const client = createHttpClient({ baseUrl: 'http://x', fetchImpl, timeoutMs: 20 });
    await expect(client.listConditions()).rejects.toMatchObject({ kind: 'timeout' });
  });

  it.each([
    [{ versions: {} }],
    [{ versions: {}, conditions: [null] }],
    [{ versions: {}, conditions: [{ condition_id: 'colyak' }] }],
    [{ versions: {}, conditions: [{ condition_id: 'colyak', active_rules: 0, coverage_note_tr: 'x' }] }],
    [{ versions: {}, conditions: [{ condition_id: 'colyak', name_tr: 'Çölyak', active_rules: '0', coverage_note_tr: 'x' }] }],
  ])('rejects a malformed condition list as invalid_response: %j', async (body) => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, body));
    const client = createHttpClient({ baseUrl: 'http://x', fetchImpl });
    await expect(client.listConditions()).rejects.toMatchObject({ kind: 'invalid_response' });
  });

  it('rejects a 200 body that is not JSON as invalid_response', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    const client = createHttpClient({ baseUrl: 'http://x', fetchImpl });
    await expect(client.listConditions()).rejects.toMatchObject({ kind: 'invalid_response' });
  });

  describe('createAnalysis answer checks (#35: a result is shown only if it matches the contract and the request)', () => {
    const request = { ingredients_text: 'buğday unu', conditions: ['colyak', 'diyabet'] };
    const reason = { rule_id: 'CEL-01', rule_type: 'presence', outcome: 'NOT_SUITABLE', detail: 'x', source: { document: 'eu-1169-2011' } };
    const ok = (condition_id: string, outcome = 'UNVERIFIED') => ({
      condition_id, outcome, outcome_label_tr: 'Doğrulanamadı', reasons: [reason], coverage: { active_rules: 0, note_tr: 'n' },
    });
    const valid = { request_id: 'r', versions: {}, mentions: [], results: [ok('colyak'), ok('diyabet')] };

    it('accepts optional arrays and mentions in contract shape', async () => {
      const body = {
        ...valid,
        mentions: [{ id: 'm1', raw: 'buğday unu', normalized: 'buğday unu', kind: 'ingredient', match: { method: 'exact', concept_name_tr: null } }],
        results: [
          { ...ok('colyak'), reasons: [{ ...reason, mention_ids: ['m1'] }], unknown_mentions: [], missing_inputs: ['sugars_g'], evidence: [{ source: 'CTD' }] },
          ok('diyabet'),
        ],
      };
      const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, body));
      const client = createHttpClient({ baseUrl: 'http://x', fetchImpl });
      await expect(client.createAnalysis(request)).resolves.toEqual(body);
    });

    it('accepts a contract-shaped answer for exactly the requested conditions', async () => {
      const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, valid));
      const client = createHttpClient({ baseUrl: 'http://x', fetchImpl });
      await expect(client.createAnalysis(request)).resolves.toEqual(valid);
    });

    it.each([
      ['no results array', { ...valid, results: undefined }],
      ['no mentions array', { ...valid, mentions: undefined }],
      ['no request_id', { ...valid, request_id: undefined }],
      ['unknown outcome', { ...valid, results: [ok('colyak', 'SAFE'), ok('diyabet')] }],
      ['reasons not an array', { ...valid, results: [{ ...ok('colyak'), reasons: null }, ok('diyabet')] }],
      ['reason without detail', { ...valid, results: [{ ...ok('colyak'), reasons: [{ ...reason, detail: 1 }] }, ok('diyabet')] }],
      ['reason without source document', { ...valid, results: [{ ...ok('colyak'), reasons: [{ ...reason, source: {} }] }, ok('diyabet')] }],
      ['coverage without note', { ...valid, results: [{ ...ok('colyak'), coverage: { active_rules: 0 } }, ok('diyabet')] }],
      ['a requested condition is missing', { ...valid, results: [ok('colyak')] }],
      ['a condition that was not requested', { ...valid, results: [ok('colyak'), ok('diyabet'), ok('laktoz_intoleransi')] }],
      ['a duplicated condition', { ...valid, results: [ok('colyak'), ok('colyak')] }],
      ['reason with an unknown outcome', { ...valid, results: [{ ...ok('colyak'), reasons: [{ ...reason, outcome: 'SAFE' }] }, ok('diyabet')] }],
      ['mention_ids not a string array', { ...valid, results: [{ ...ok('colyak'), reasons: [{ ...reason, mention_ids: [1] }] }, ok('diyabet')] }],
      ['unknown_mentions not a string array', { ...valid, results: [{ ...ok('colyak'), unknown_mentions: 'm1' }, ok('diyabet')] }],
      ['missing_inputs not a string array', { ...valid, results: [{ ...ok('colyak'), missing_inputs: [null] }, ok('diyabet')] }],
      ['evidence not an array of objects', { ...valid, results: [{ ...ok('colyak'), evidence: ['CTD'] }, ok('diyabet')] }],
      ['a mention without raw text', { ...valid, mentions: [{ id: 'm1', match: { method: 'exact' } }] }],
      ['a mention without match', { ...valid, mentions: [{ id: 'm1', raw: 'şeker' }] }],
    ])('rejects %s as invalid_response', async (_name, body) => {
      const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, body));
      const client = createHttpClient({ baseUrl: 'http://x', fetchImpl });
      await expect(client.createAnalysis(request)).rejects.toMatchObject({ kind: 'invalid_response' });
    });

    it('times out an analysis like any request', async () => {
      const fetchImpl = jest.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      }));
      const client = createHttpClient({ baseUrl: 'http://x', fetchImpl, timeoutMs: 20 });
      await expect(client.createAnalysis(request)).rejects.toMatchObject({ kind: 'timeout' });
    });

    it('a 500 with a non-JSON body is still an http error with its status', async () => {
      const fetchImpl = jest.fn().mockResolvedValue(new Response('Internal Server Error', { status: 500 }));
      const client = createHttpClient({ baseUrl: 'http://x', fetchImpl });
      await expect(client.createAnalysis(request)).rejects.toMatchObject({ kind: 'http', status: 500 });
    });
  });

  describe('Retry-After on 429', () => {
    const problem = { type: 'about:blank', title: 'Too Many Requests', status: 429 };
    it.each([
      ['12', 12],
      ['0', 0],
      [null, undefined],
      ['soon', undefined],
      ['-3', undefined],
      ['Wed, 21 Oct 2026 07:28:00 GMT', undefined],
    ])('Retry-After %p → retryAfterSeconds %p', async (header, expected) => {
      const headers: Record<string, string> = { 'content-type': 'application/problem+json' };
      if (header !== null) headers['retry-after'] = header;
      const fetchImpl = jest.fn().mockResolvedValue(new Response(JSON.stringify(problem), { status: 429, headers }));
      const client = createHttpClient({ baseUrl: 'http://x', fetchImpl });
      const err = await client.listConditions().catch((e) => e);
      expect(err).toMatchObject({ kind: 'http', status: 429 });
      expect(err.retryAfterSeconds).toBe(expected);
    });
  });

  it('the testRules option is exposed on the client (default off)', () => {
    const fetchImpl = jest.fn();
    expect(createHttpClient({ baseUrl: 'http://x', fetchImpl }).testRules).toBeFalsy();
    expect(createHttpClient({ baseUrl: 'http://x', fetchImpl, testRules: true }).testRules).toBe(true);
  });
});

describe('more conditions than one request may carry', () => {
  const ids = Array.from({ length: 13 }, (_, index) => `durum_${index}`);
  const reply = (requested: string[], patch: object = {}) => ({
    request_id: 'r', versions: { rules: 'a' }, disclaimer: 'Demo.', explanation: { generator: 'llm', text_tr: 'x' },
    mentions: [{ id: 'm1', raw: 'süt', normalized: 'süt', kind: 'ingredient', match: { method: 'exact' } }],
    results: requested.map((condition_id) => ({
      condition_id, outcome: 'UNVERIFIED', outcome_label_tr: 'Doğrulanamadı', reasons: [], coverage: { active_rules: 1, note_tr: '' },
    })),
    ...patch,
  });
  function service(patch: (call: number) => object = () => ({})) {
    const sent: string[][] = [];
    const fetchImpl = jest.fn(async (_: string, init: RequestInit) => {
      const { conditions } = JSON.parse(init.body as string);
      const answer = reply(conditions, patch(sent.push(conditions)));
      return { ok: true, status: 200, json: async () => answer, headers: new Headers() } as Response;
    });
    return { sent, client: createHttpClient({ baseUrl: 'http://localhost:8000', fetchImpl }) };
  }

  it('asks in parts of ten and answers as one, in the order asked', async () => {
    const { sent, client } = service();
    const answer = await client.createAnalysis({ ingredients_text: 'süt', conditions: ids });
    expect(sent).toEqual([ids.slice(0, 10), ids.slice(10)]);
    expect(answer.results.map(({ condition_id }) => condition_id)).toEqual(ids);
    expect(answer.mentions).toHaveLength(1);
    // Each explanation covers only its own part.
    expect(answer.explanation).toBeUndefined();
  });

  it('is an error, never half an answer, when one part fails or the parts do not belong together', async () => {
    const changed = service((call) => (call === 2 ? { versions: { rules: 'b' } } : {}));
    await expect(changed.client.createAnalysis({ ingredients_text: 'süt', conditions: ids })).rejects.toMatchObject({ kind: 'invalid_response' });
    const short = service((call) => (call === 2 ? { results: [] } : {}));
    await expect(short.client.createAnalysis({ ingredients_text: 'süt', conditions: ids })).rejects.toMatchObject({ kind: 'invalid_response' });
  });
});

describe('whether the service was reached', () => {
  it('is a no after a broken connection, and a yes after any answer, also a refusal', async () => {
    const down = createHttpClient({ baseUrl: 'http://localhost:8000', fetchImpl: jest.fn().mockRejectedValue(new Error('x')) as never });
    await expect(down.findProducts!({ barcode: '8690000000017' })).rejects.toBeTruthy();
    expect(reached()).toBe(false);
    const refuses = createHttpClient({ baseUrl: 'http://localhost:8000', fetchImpl: jest.fn().mockResolvedValue({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) }) as never });
    await expect(refuses.findProducts!({ barcode: '8690000000017' })).rejects.toBeTruthy();
    expect(reached()).toBe(true);
  });
});
