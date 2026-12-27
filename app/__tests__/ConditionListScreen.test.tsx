import { AccessibilityInfo } from 'react-native';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { ConditionListScreen } from '../src/features/conditions/ConditionListScreen';
import { createMockClient } from '../src/api/mock';
import type { ApiClient } from '../src/api/client';
import fixture from '../src/api/mock/conditions.json';
import { t } from '../src/i18n';

const selection = { title: 'Neye dikkat ediyorsun?', selectedIds: [], onToggle: jest.fn() };

describe('ConditionListScreen', () => {
  it('shows loading, then every condition from the API; its coverage note is read out with it', async () => {
    await render(<ConditionListScreen {...selection} client={createMockClient({ delayMs: 50 })} />);
    expect(screen.getByLabelText(t('conditions.loading'))).toBeTruthy();
    for (const c of fixture.conditions) {
      expect(await screen.findByText(c.name_tr)).toBeTruthy();
    }
    const [first] = fixture.conditions;
    expect(screen.getByRole('checkbox', { name: first.name_tr }).props.accessibilityHint).toContain(first.coverage_note_tr);
  });

  it('marks conditions without active rules with the FR-13 note', async () => {
    await render(<ConditionListScreen {...selection} client={createMockClient({ delayMs: 0 })} />);
    await screen.findByText(fixture.conditions[0].name_tr);
    const withoutRules = fixture.conditions.filter((c) => c.active_rules === 0).length;
    expect(screen.queryAllByText(t('conditions.noActiveRules'))).toHaveLength(withoutRules);
  });

  it('shows the empty state with a retry button', async () => {
    await render(<ConditionListScreen {...selection} client={createMockClient({ delayMs: 0, mode: 'empty' })} />);
    expect(await screen.findByText(t('conditions.empty'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('common.retry') })).toBeTruthy();
  });

  it('announces the error and empty feedback to screen readers', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    await render(<ConditionListScreen {...selection} client={createMockClient({ delayMs: 0, mode: 'error' })} />);
    await screen.findByText(t('errors.network'));
    expect(announce).toHaveBeenCalledWith(t('errors.network'));
    announce.mockClear();
    await render(<ConditionListScreen {...selection} client={createMockClient({ delayMs: 0, mode: 'empty' })} />);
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
    await render(<ConditionListScreen {...selection} client={client} />);
    expect(await screen.findByText(t('errors.network'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByText(fixture.conditions[0].name_tr)).toBeTruthy();
    expect(calls).toBe(2);
  });

  describe('with the allergies', () => {
    const allergies = ['Yumurta', 'Yer fıstığı', 'Soya', 'Süt', 'Sert kabuklu meyve', 'Balık', 'Kabuklu deniz ürünü', 'Yumuşakça', 'Susam', 'Hardal', 'Kereviz', 'Acı bakla']
      .map((name, index) => ({ ...fixture.conditions[0], condition_id: `a${index}_alerjisi`, name_tr: `${name} alerjisi` }));
    const client: ApiClient = {
      listConditions: async () => ({ versions: {}, conditions: [...allergies, ...fixture.conditions] } as never), createAnalysis: jest.fn(),
    };

    it('puts the allergy group right after Çölyak and opens the allergies on demand', async () => {
      await render(<ConditionListScreen {...selection} client={client} />);
      await screen.findByRole('checkbox', { name: fixture.conditions[0].name_tr });
      expect(screen.getAllByRole('checkbox')).toHaveLength(fixture.conditions.length);
      const group = screen.getByRole('button', { name: 'Gıda alerjisi' });
      expect(group.props.accessibilityState.expanded).toBe(false);
      expect(screen.getAllByText(/^(Çölyak|Gıda alerjisi|Laktoz intoleransı|Sülfit hassasiyeti|Diyabet|Hipertansiyon|Kronik böbrek hastalığı|Fenilketonüri)$/)
        .map(({ props }) => props.children)).toEqual([
        'Çölyak', 'Gıda alerjisi', 'Laktoz intoleransı', 'Sülfit hassasiyeti', 'Diyabet', 'Hipertansiyon',
        'Kronik böbrek hastalığı', 'Fenilketonüri',
      ]);
      // Someone looking for a peanut allergy has to see that this is the place.
      expect(screen.getByText('Yumurta alerjisi, Yer fıstığı alerjisi, Soya alerjisi ve 9 tane daha')).toBeTruthy();
      await fireEvent.press(group);
      expect(screen.getAllByRole('checkbox')).toHaveLength(19);
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Susam alerjisi' }));
      expect(selection.onToggle).toHaveBeenCalledWith('a8_alerjisi');
    });

    it('never hides a chosen allergy', async () => {
      await render(<ConditionListScreen {...selection} selectedIds={['a3_alerjisi']} client={client} />);
      expect((await screen.findByRole('checkbox', { name: 'Süt alerjisi' })).props.accessibilityState.checked).toBe(true);
      expect(screen.getByRole('button', { name: 'Gıda alerjisi' }).props.accessibilityState.expanded).toBe(true);
    });
  });
});
