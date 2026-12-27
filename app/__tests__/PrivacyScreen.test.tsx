import { render, screen } from '@testing-library/react-native';
import * as GoogleScan from '../src/features/scan/googleScan';
import { PrivacyScreen } from '../src/features/settings/SettingsScreen';
import { t } from '../src/i18n';

jest.mock('../src/features/scan/googleScan', () => ({ __esModule: true, cloudOcrAvailable: false }));

it.each([
  [false, 'privacy.sentBody', 'privacy.sentCloudBody'],
  [true, 'privacy.sentCloudBody', 'privacy.sentBody'],
] as const)('says where the photo goes (cloud reading on: %s)', async (on, shown, hidden) => {
  jest.replaceProperty(GoogleScan, 'cloudOcrAvailable', on);
  await render(<PrivacyScreen onBack={jest.fn()} />);
  expect(screen.getByText(t(shown))).toBeTruthy();
  expect(screen.queryByText(t(hidden))).toBeNull();
});
