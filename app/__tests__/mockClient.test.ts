import { createMockClient } from '../src/api/mock';
import { ApiError } from '../src/api/errors';
import conditionsFixture from '../src/api/mock/conditions.json';

describe('mock API client', () => {
  it('returns the recorded condition list', async () => {
    const client = createMockClient({ delayMs: 0 });
    const res = await client.listConditions();
    expect(res).toEqual(conditionsFixture);
    expect(res.conditions.length).toBeGreaterThan(0);
  });

  it('returns an analysis whose results only cover the requested conditions', async () => {
    const client = createMockClient({ delayMs: 0 });
    const res = await client.createAnalysis({ ingredients_text: 'şeker', conditions: ['colyak'] });
    expect(res.results.map((r) => r.condition_id)).toEqual(['colyak']);
    expect(typeof res.request_id).toBe('string');
  });

  it('returns one result for every listed condition, in request order', async () => {
    const client = createMockClient({ delayMs: 0 });
    const ids = conditionsFixture.conditions.map((c) => c.condition_id).reverse();
    const res = await client.createAnalysis({ ingredients_text: 'şeker', conditions: ids });
    expect(res.results.map((r) => r.condition_id)).toEqual(ids);
  });

  it('drops the recorded explanation when the selection differs from the recorded one', async () => {
    const client = createMockClient({ delayMs: 0 });
    const res = await client.createAnalysis({ ingredients_text: 'şeker', conditions: ['hipertansiyon'] });
    expect(res.explanation).toBeUndefined();
  });

  it('error mode rejects with a network ApiError', async () => {
    const client = createMockClient({ delayMs: 0, mode: 'error' });
    await expect(client.listConditions()).rejects.toBeInstanceOf(ApiError);
    await expect(client.listConditions()).rejects.toMatchObject({ kind: 'network' });
  });

  it('empty mode returns an empty condition list', async () => {
    const client = createMockClient({ delayMs: 0, mode: 'empty' });
    const res = await client.listConditions();
    expect(res.conditions).toEqual([]);
  });
});
