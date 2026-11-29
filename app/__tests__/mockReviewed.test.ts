import { createMockClient } from '../src/api/mock';
import { resolveApiConfig } from '../src/api';
import reviewed from '../src/api/mock/analysis-reviewed.json';

describe('mock API: reviewed-fixture mode', () => {
  it('is selected with EXPO_PUBLIC_API_URL=mock:reviewed', () => {
    expect(resolveApiConfig('mock:reviewed')).toEqual({ kind: 'mock', mode: 'reviewed' });
  });

  it('answers with the recorded reviewed-fixture results, filtered to the request', async () => {
    const client = createMockClient({ delayMs: 0, mode: 'reviewed' });
    const res = await client.createAnalysis({ ingredients_text: 'x', conditions: ['diyabet', 'colyak'] });
    expect(res.results.map((r) => [r.condition_id, r.outcome])).toEqual([
      ['diyabet', 'CAUTION'],
      ['colyak', 'NOT_SUITABLE'],
    ]);
  });

  it('lists conditions with the active rule counts that produced those results', async () => {
    const client = createMockClient({ delayMs: 0, mode: 'reviewed' });
    const { conditions } = await client.listConditions();
    for (const r of reviewed.results) {
      expect(conditions.find((c) => c.condition_id === r.condition_id)!.active_rules).toBe(r.coverage.active_rules);
    }
  });

  it('empty mode answers an analysis with no results', async () => {
    const client = createMockClient({ delayMs: 0, mode: 'empty' });
    const res = await client.createAnalysis({ ingredients_text: 'x', conditions: ['colyak'] });
    expect(res.results).toEqual([]);
  });

  it.each(['results-empty', 'results-error'] as const)('%s keeps the condition list (result states stay reachable)', async (mode) => {
    expect(resolveApiConfig(`mock:${mode}`)).toEqual({ kind: 'mock', mode });
    const client = createMockClient({ delayMs: 0, mode });
    expect((await client.listConditions()).conditions.length).toBeGreaterThan(0);
  });

  it('results-empty answers no results; results-error rejects with a network error', async () => {
    const body = { ingredients_text: 'x', conditions: ['colyak'] };
    expect((await createMockClient({ delayMs: 0, mode: 'results-empty' }).createAnalysis(body)).results).toEqual([]);
    await expect(createMockClient({ delayMs: 0, mode: 'results-error' }).createAnalysis(body)).rejects.toMatchObject({ kind: 'network' });
  });

  it.each(['ok', 'reviewed', 'empty', 'error', 'slow', 'results-empty', 'results-error'] as const)(
    'every mock mode marks its answers as recorded examples (%s)', (mode) => {
      expect(createMockClient({ mode }).recordedExample).toBe(true);
    },
  );
});
