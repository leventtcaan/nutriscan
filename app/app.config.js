// One code, four apps. app.json holds what they share; this file adds what differs and refuses a wrong build.
//   APP_ENV=local (default) | demo | staging | production
// Every environment is a separate app on the phone (own bundle id, name and icon), so a demo can sit next to the real
// one and never reads its data. The checks run in every build: the API address is baked into the app, so a mistake here
// cannot be repaired on the server.
const environments = {
  local: { name: ' Local', suffix: '.local', icon: './assets/icon-local.png' },
  demo: { name: ' Demo', suffix: '.demo', icon: './assets/icon-demo.png' },
  staging: { name: ' Test', suffix: '.staging', icon: './assets/icon-staging.png' },
  production: { name: '', suffix: '', icon: './assets/icon.png' },
};
const released = ['staging', 'production'];

const LOCAL_HOST = /^(localhost|.*\.local(host)?|127\..*|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|169\.254\..*|0\.0\.0\.0|\[.*\])$/;

/** What is wrong with this build's settings; empty when it may be built. */
function problems({ APP_ENV = 'local', EXPO_PUBLIC_API_URL: url = '', EXPO_PUBLIC_TEST_RULES: draftRules = '' }) {
  if (!Object.hasOwn(environments, APP_ENV)) return [`APP_ENV must be one of ${Object.keys(environments).join(', ')}`];
  const found = [];
  if (released.includes(APP_ENV)) {
    let address = null;
    try {
      address = new URL(url);
    } catch {
      // "", "mock" and anything else that is not an address
    }
    if (address?.protocol !== 'https:') found.push('EXPO_PUBLIC_API_URL must be an https:// address');
    else if (LOCAL_HOST.test(address.hostname)) found.push('EXPO_PUBLIC_API_URL must not be a local address');
    else if (address.origin !== url) found.push('EXPO_PUBLIC_API_URL must be only the address, without a path or a final "/"');
    else if (APP_ENV === 'production' && /(^|[.-])(staging|test|demo|dev)([.-]|$)/.test(address.hostname)) {
      found.push('EXPO_PUBLIC_API_URL looks like a test server');
    }
    if (draftRules !== '' && draftRules !== '0') found.push('EXPO_PUBLIC_TEST_RULES (draft rules) is for the demo only');
  }
  if (APP_ENV === 'demo' && draftRules !== '1') found.push('a demo must say that its rules are drafts: EXPO_PUBLIC_TEST_RULES=1');
  return found;
}

module.exports = ({ config }) => {
  const found = problems(process.env);
  if (found.length > 0) throw new Error(`This app cannot be built:\n- ${found.join('\n- ')}`);
  const environment = process.env.APP_ENV ?? 'local';
  const { name, suffix, icon } = environments[environment];
  const { NSLocalNetworkUsageDescription, ...infoPlist } = config.ios.infoPlist ?? {};
  return {
    ...config,
    name: config.name + name,
    icon,
    scheme: config.scheme + suffix.replace('.', '-'),
    ios: {
      ...config.ios,
      bundleIdentifier: config.ios.bundleIdentifier + suffix,
      // Only a build that talks to a computer on the same Wi-Fi asks for the local network.
      infoPlist: released.includes(environment) ? infoPlist : { ...infoPlist, NSLocalNetworkUsageDescription },
    },
    extra: { ...config.extra, environment },
  };
};
module.exports.problems = problems;
