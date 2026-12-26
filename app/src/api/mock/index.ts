import type { ApiClient } from '../client';
import { ApiError } from '../errors';
import type { AnalysisResponse } from '../types';
import reviewedFixture from './analysis-reviewed.json';
import analysisFixture from './analysis.json';
import conditionsFixture from './conditions.json';

// results-empty / results-error leave the condition list intact so the result screen's empty and error states can be reached.
export type MockMode = 'ok' | 'error' | 'empty' | 'slow' | 'reviewed' | 'results-empty' | 'results-error';

interface MockClientOptions {
  mode?: MockMode;
  delayMs?: number;
  testRules?: boolean;
}

function copyFixture<T>(fixture: T): T {
  return JSON.parse(JSON.stringify(fixture)) as T;
}

export function createMockClient({ mode = 'ok', delayMs = 600, testRules }: MockClientOptions = {}): ApiClient {
  async function waitForResponse(): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, mode === 'slow' ? 5000 : delayMs));
    if (mode === 'error') {
      throw new ApiError('network', 'Simulated network failure.');
    }
  }

  return {
    recordedExample: true,
    testRules,
    async listConditions() {
      await waitForResponse();
      const response = copyFixture(conditionsFixture);
      if (mode === 'empty') {
        response.conditions = [];
      } else if (mode === 'reviewed') {
        const ruleCounts = new Map(reviewedFixture.results.map(({ condition_id, coverage }) => [
          condition_id, coverage.active_rules,
        ]));
        for (const condition of response.conditions) {
          condition.active_rules = ruleCounts.get(condition.condition_id) ?? condition.active_rules;
        }
      }
      return response;
    },
    async createAnalysis(body) {
      const requestedConditions = [...body.conditions];
      await waitForResponse();
      if (mode === 'results-error') {
        throw new ApiError('network', 'Simulated network failure.');
      }
      const fixture = mode === 'reviewed' ? reviewedFixture : analysisFixture;
      const response = copyFixture(fixture as AnalysisResponse);
      if (mode === 'empty' || mode === 'results-empty') {
        response.results = [];
        delete response.explanation;
        return response;
      }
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
