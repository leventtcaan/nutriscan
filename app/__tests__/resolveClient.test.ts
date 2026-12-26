import { resolveApiConfig, resolveTestRules } from '../src/api';

describe('API selection from EXPO_PUBLIC_API_URL', () => {
  it.each([
    [undefined, { kind: 'mock', mode: 'ok' }],
    ['', { kind: 'mock', mode: 'ok' }],
    ['mock', { kind: 'mock', mode: 'ok' }],
    ['mock:error', { kind: 'mock', mode: 'error' }],
    ['mock:empty', { kind: 'mock', mode: 'empty' }],
    ['mock:slow', { kind: 'mock', mode: 'slow' }],
    ['http://192.168.1.5:8000', { kind: 'http', baseUrl: 'http://192.168.1.5:8000' }],
    ['https://api.example.test', { kind: 'http', baseUrl: 'https://api.example.test' }],
  ])('%p → %p', (value, expected) => {
    expect(resolveApiConfig(value)).toEqual(expected);
  });

  it.each(['http://localhost:8000', 'http://127.0.0.1:8000', 'http://10.0.0.4:8000', 'http://172.20.10.7:8000', 'http://192.168.1.5:8000'])(
    'allows cleartext only for a local or private-network host: %p',
    (value) => {
      expect(resolveApiConfig(value)).toEqual({ kind: 'http', baseUrl: value });
    },
  );

  it.each(['http://api.example.com', 'http://8.8.8.8:8000', 'http://172.32.0.1', 'http://192.168.1.5.evil.test', 'http://192.168.1.5.6:8000', 'http://user@192.168.1.5', 'http://localhost@evil.test'])(
    'rejects cleartext to a public host: %p',
    (value) => {
      expect(() => resolveApiConfig(value)).toThrow();
    },
  );

  it('throws on an unrecognised value instead of silently using the mock', () => {
    expect(() => resolveApiConfig('localhost:8000')).toThrow();
    expect(() => resolveApiConfig('mock:typo')).toThrow();
  });
});

describe('EXPO_PUBLIC_TEST_RULES (demo against the test rule table)', () => {
  it.each([[undefined, false], ['', false], ['0', false], ['1', true]])('%p → %p', (value, expected) => {
    expect(resolveTestRules(value)).toBe(expected);
  });

  it('throws on any other value instead of guessing', () => {
    expect(() => resolveTestRules('yes')).toThrow();
    expect(() => resolveTestRules('true ')).toThrow();
  });

  it('accepts a computer on the same network by its .local name, which survives a change of network', () => {
    expect(resolveApiConfig('http://my-mac.local:8000')).toEqual({ kind: 'http', baseUrl: 'http://my-mac.local:8000' });
    for (const url of ['http://my-mac.local.example.com', 'http://.local', 'http://a.b.local', 'http://my-mac.locale']) {
      expect(() => resolveApiConfig(url)).toThrow();
    }
  });
});
