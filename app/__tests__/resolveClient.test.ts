import { resolveApiConfig } from '../src/api';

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

  it('throws on an unrecognised value instead of silently using the mock', () => {
    expect(() => resolveApiConfig('localhost:8000')).toThrow();
    expect(() => resolveApiConfig('mock:typo')).toThrow();
  });
});
