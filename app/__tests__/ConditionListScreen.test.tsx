import { AccessibilityInfo } from 'react-native';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { ConditionListScreen } from '../src/features/conditions/ConditionListScreen';
import { createMockClient } from '../src/api/mock';
import type { ApiClient } from '../src/api/client';
import fixture from '../src/api/mock/conditions.json';
import { t } from '../src/i18n';

describe('ConditionListScreen', () => {
  it('shows loading, then every condition from the API with its coverage note', async () => {
    await render(<ConditionListScreen client={createMockClient({ delayMs: 50 })} />);
    expect(screen.getByLabelText(t('conditions.loading'))).toBeTruthy();
    for (const c of fixture.conditions) {
      expect(await screen.findByText(c.name_tr)).toBeTruthy();
    }
    expect(screen.getAllByText(fixture.conditions[0].coverage_note_tr).length).toBeGreaterThan(0);
  });

  it('marks conditions without active rules with the FR-13 note', async () => {
    await render(<ConditionListScreen client={createMockClient({ delayMs: 0 })} />);
    await screen.findByText(fixture.conditions[0].name_tr);
    const withoutRules = fixture.conditions.filter((c) => c.active_rules === 0).length;
    expect(screen.queryAllByText(t('conditions.noActiveRules'))).toHaveLength(withoutRules);
  });

  it('shows the empty state with a retry button', async () => {
    await render(<ConditionListScreen client={createMockClient({ delayMs: 0, mode: 'empty' })} />);
    expect(await screen.findByText(t('conditions.empty'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('common.retry') })).toBeTruthy();
  });

  it('announces the error and empty feedback to screen readers', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    await render(<ConditionListScreen client={createMockClient({ delayMs: 0, mode: 'error' })} />);
    await screen.findByText(t('errors.network'));
    expect(announce).toHaveBeenCalledWith(t('errors.network'));
    announce.mockClear();
    await render(<ConditionListScreen client={createMockClient({ delayMs: 0, mode: 'empty' })} />);
    await screen.findByText(t('conditions.empty'));
    expect(announce).toHaveBeenCalledWith(t('conditions.empty'));
    announce.mockRestore();
  });

  it('shows the error state and recovers on retry', async () => {
    const failing = createMockClient({ delayMs: 0, mode: 'error' });
    const ok = createMockClient({ delayMs: 0 });
    let calls = 0;
    const client: ApiClient = {
      listConditions: () => (calls++ === 0 ? failing.listConditions() : ok.listConditions()),
      createAnalysis: ok.createAnalysis,
    };
    await render(<ConditionListScreen client={client} />);
    expect(await screen.findByText(t('errors.network'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByText(fixture.conditions[0].name_tr)).toBeTruthy();
    expect(calls).toBe(2);
  });
});
