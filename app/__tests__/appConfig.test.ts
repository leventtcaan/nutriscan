const createConfig = require('../app.config');
const shared = require('../app.json').expo;

const PRODUCTION = { APP_ENV: 'production', EXPO_PUBLIC_API_URL: 'https://api.example.com' };
const saved = process.env;

function build(env: Record<string, string>) {
  process.env = { NODE_ENV: 'test', ...env };
  return createConfig({ config: shared });
}

afterEach(() => {
  process.env = saved;
});

describe('app environments', () => {
  it('gives every environment its own app on the phone', () => {
    const apps = [
      build({}),
      build({ APP_ENV: 'demo', EXPO_PUBLIC_TEST_RULES: '1', EXPO_PUBLIC_API_URL: 'http://my-mac.local:8000' }),
      build({ APP_ENV: 'staging', EXPO_PUBLIC_API_URL: 'https://staging-api.example.com' }),
      build(PRODUCTION),
    ];
    for (const field of ['name', 'icon', 'scheme'] as const) {
      expect(new Set(apps.map((app) => app[field])).size).toBe(4);
    }
    expect(new Set(apps.map((app) => app.ios.bundleIdentifier)).size).toBe(4);
    expect(apps.map((app) => app.extra.environment)).toEqual(['local', 'demo', 'staging', 'production']);
  });

  it('keeps the shared settings and the released identity', () => {
    const app = build(PRODUCTION);
    expect(app.name).toBe(shared.name);
    expect(app.ios.bundleIdentifier).toBe(shared.ios.bundleIdentifier);
    expect(app.plugins).toEqual(shared.plugins);
  });

  it('asks for the local network only where a computer on the same Wi-Fi is used', () => {
    expect(build({}).ios.infoPlist.NSLocalNetworkUsageDescription).toBeTruthy();
    expect(build(PRODUCTION).ios.infoPlist).not.toHaveProperty('NSLocalNetworkUsageDescription');
  });

  it.each([
    ['no address', { EXPO_PUBLIC_API_URL: '' }],
    ['the mock', { EXPO_PUBLIC_API_URL: 'mock' }],
    ['plain http', { EXPO_PUBLIC_API_URL: 'http://api.example.com' }],
    ['this computer', { EXPO_PUBLIC_API_URL: 'https://localhost:8000' }],
    ['a computer on the Wi-Fi', { EXPO_PUBLIC_API_URL: 'https://192.168.1.5' }],
    ['a Bonjour name', { EXPO_PUBLIC_API_URL: 'https://my-mac.local' }],
    ['the test server', { EXPO_PUBLIC_API_URL: 'https://staging-api.example.com' }],
    ['a path', { EXPO_PUBLIC_API_URL: 'https://api.example.com/' }],
    ['draft rules', { EXPO_PUBLIC_TEST_RULES: '1' }],
  ])('refuses a production build with %s', (_, change) => {
    expect(() => build({ ...PRODUCTION, ...change })).toThrow('cannot be built');
  });

  it('refuses an unknown environment and a demo that hides its draft rules', () => {
    expect(() => build({ APP_ENV: 'prod' })).toThrow('APP_ENV');
    expect(() => build({ APP_ENV: 'demo', EXPO_PUBLIC_API_URL: 'http://my-mac.local:8000' })).toThrow('drafts');
  });
});
