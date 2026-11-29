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
});
