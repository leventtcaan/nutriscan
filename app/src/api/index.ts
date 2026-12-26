import type { ApiClient } from './client';
import { createHttpClient } from './http';
import { createMockClient, type MockMode } from './mock';

type ApiConfig = { kind: 'mock'; mode: MockMode } | { kind: 'http'; baseUrl: string };

// Cleartext HTTP only for local development: loopback and private-network (RFC 1918) hosts. Everything else must be
// HTTPS (07 §5); the final local-demo policy is open question Q4.
function isLocalHost(url: string): boolean {
  // Parsed by hand: React Native's URL implementation does not reliably expose `hostname`.
  const match = /^http:\/\/(\[::1\]|[^/:?#@]+)(?::\d+)?(?:[/?#]|$)/i.exec(url);
  if (!match) {
    return false;
  }
  const host = match[1].toLowerCase();
  if (host === 'localhost' || host === '[::1]') {
    return true;
  }
  // Bonjour name: resolved only on the local network, and it stays the same when the computer's address changes.
  if (/^[a-z0-9-]+\.local$/.test(host)) {
    return true;
  }
  const octets = host.split('.');
  if (octets.length !== 4 || !octets.every((o) => /^\d{1,3}$/.test(o) && Number(o) <= 255)) {
    return false;
  }
  const [a, b] = octets.map(Number);
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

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
    case 'mock:reviewed':
      return { kind: 'mock', mode: 'reviewed' };
    case 'mock:results-empty':
      return { kind: 'mock', mode: 'results-empty' };
    case 'mock:results-error':
      return { kind: 'mock', mode: 'results-error' };
    default:
      if (value.startsWith('https://') || (value.startsWith('http://') && isLocalHost(value))) {
        return { kind: 'http', baseUrl: value };
      }
      throw new Error('Unsupported EXPO_PUBLIC_API_URL value.');
  }
}

export function resolveTestRules(value: string | undefined): boolean {
  switch (value) {
    case undefined:
    case '':
    case '0':
      return false;
    case '1':
      return true;
    default:
      throw new Error('Unsupported EXPO_PUBLIC_TEST_RULES value.');
  }
}

export function createApiClient(config: ApiConfig, { testRules = false }: { testRules?: boolean } = {}): ApiClient {
  return config.kind === 'http' ? createHttpClient({ ...config, testRules }) : createMockClient({ ...config, testRules });
}

export const api = createApiClient(resolveApiConfig(process.env.EXPO_PUBLIC_API_URL), {
  testRules: resolveTestRules(process.env.EXPO_PUBLIC_TEST_RULES),
});
