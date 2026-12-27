import { render, screen } from '@testing-library/react-native';
import { PrivacyScreen } from '../src/features/settings/SettingsScreen';
import { t } from '../src/i18n';

it('says the photo stays on the phone', async () => {
  await render(<PrivacyScreen onBack={jest.fn()} />);
  expect(screen.getByText(t('privacy.sentBody'))).toBeTruthy();
});
