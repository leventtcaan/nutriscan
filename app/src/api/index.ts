import type { ApiClient } from './client';
import { createHttpClient } from './http';
import { createMockClient, type MockMode } from './mock';

type ApiConfig = { kind: 'mock'; mode: MockMode } | { kind: 'http'; baseUrl: string };

export function resolveApiConfig(value: string | undefined): ApiConfig {
  switch (value) {
    case undefined:
    case '':
    case 'mock':
      return { kind: 'mock', mode: 'ok' };
    case 'mock:error':
      return { kind: 'mock', mode: 'error' };
    case 'mock:empty':
      return { kind: 'mock', mode: 'empty' };
    case 'mock:slow':
      return { kind: 'mock', mode: 'slow' };
    default:
      if (value.startsWith('http://') || value.startsWith('https://')) {
        return { kind: 'http', baseUrl: value };
      }
      throw new Error('Unsupported EXPO_PUBLIC_API_URL value.');
  }
}

export function createApiClient(config: ApiConfig): ApiClient {
  return config.kind === 'http' ? createHttpClient(config) : createMockClient(config);
}

export const api = createApiClient(resolveApiConfig(process.env.EXPO_PUBLIC_API_URL));
