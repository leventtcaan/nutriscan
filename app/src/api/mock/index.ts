import type { ApiClient } from '../client';
import { ApiError } from '../errors';
import type { AnalysisResponse } from '../types';
import analysisFixture from './analysis.json';
import conditionsFixture from './conditions.json';

export type MockMode = 'ok' | 'error' | 'empty' | 'slow';

interface MockClientOptions {
  mode?: MockMode;
  delayMs?: number;
}

function copyFixture<T>(fixture: T): T {
  return JSON.parse(JSON.stringify(fixture)) as T;
}

export function createMockClient({ mode = 'ok', delayMs = 600 }: MockClientOptions = {}): ApiClient {
  async function waitForResponse(): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, mode === 'slow' ? 5000 : delayMs));
    if (mode === 'error') {
      throw new ApiError('network', 'Simulated network failure.');
    }
  }

  return {
    async listConditions() {
      await waitForResponse();
      const response = copyFixture(conditionsFixture);
      if (mode === 'empty') {
        response.conditions = [];
      }
      return response;
    },
    async createAnalysis(body) {
      const requestedConditions = [...body.conditions];
      await waitForResponse();
      const response = copyFixture(analysisFixture as AnalysisResponse);
      const resultsById = new Map(response.results.map((result) => [result.condition_id, result]));
      const recordedIds = response.results.map((result) => result.condition_id);
      response.results = requestedConditions.flatMap((id) => {
        const result = resultsById.get(id);
        return result ? [result] : [];
      });
      // The recorded explanation describes the recorded selection only; any other selection gets none (07 §3: section hidden).
      const sameSelection = recordedIds.length === requestedConditions.length
        && recordedIds.every((id) => requestedConditions.includes(id));
      if (!sameSelection) {
        delete response.explanation;
      }
      return response;
    },
  };
}
