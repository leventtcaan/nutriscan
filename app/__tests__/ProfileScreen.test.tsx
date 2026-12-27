import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ApiClient } from '../src/api/client';
import { ApiError } from '../src/api/errors';
import { createMockClient } from '../src/api/mock';
import fixture from '../src/api/mock/conditions.json';
import { ProfileScreen } from '../src/features/profile/ProfileScreen';
import { t } from '../src/i18n';
import { createMemoryProfileStorage } from '../src/state/profileStorage';
import { getSession, resetSession, updateSession } from '../src/state/session';

const [first, second] = fixture.conditions;

beforeEach(() => resetSession());

describe('ProfileScreen (07 §3 Profil)', () => {
  it('lists every condition as an unchecked checkbox and keeps "continue" disabled with its reason', async () => {
    const onContinue = jest.fn();
    await render(
      <ProfileScreen client={createMockClient({ delayMs: 0 })} storage={createMemoryProfileStorage()} onContinue={onContinue} />,
    );
    const box = await screen.findByRole('checkbox', { name: first.name_tr });
    expect(box.props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getAllByRole('checkbox')).toHaveLength(fixture.conditions.length);
    expect(screen.getByText(t('profile.selectFirst'))).toBeTruthy();
    const button = screen.getByRole('button', { name: t('common.continue') });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(button);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('keeps taps in a draft and saves the final selection only on "continue"', async () => {
    const storage = createMemoryProfileStorage();
    const onContinue = jest.fn();
    await render(<ProfileScreen client={createMockClient({ delayMs: 0 })} storage={storage} onContinue={onContinue} />);
    await fireEvent.press(await screen.findByRole('checkbox', { name: second.name_tr }));
    await fireEvent.press(screen.getByRole('checkbox', { name: first.name_tr }));
    expect(screen.getByRole('checkbox', { name: first.name_tr }).props.accessibilityState).toMatchObject({ checked: true });
    expect(storage.saved).toEqual([]);
    expect(getSession().selected).toEqual([]);
    expect(screen.queryByText(t('profile.selectFirst'))).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t('common.continue') }));
    expect(storage.saved).toEqual([[second.condition_id, first.condition_id]]);
    expect(getSession().selected).toEqual([second.condition_id, first.condition_id]);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('waits for the write before continuing and shows an error with the draft still selected if it fails', async () => {
    const storage = createMemoryProfileStorage([first.condition_id]);
    let rejectWrite!: (error: Error) => void;
    const write = jest.spyOn(storage, 'save').mockReturnValueOnce(new Promise<void>((_, reject) => { rejectWrite = reject; }));
    const onContinue = jest.fn();
    updateSession({ selected: [first.condition_id] });
    await render(<ProfileScreen client={createMockClient({ delayMs: 0 })} storage={storage} onContinue={onContinue} />);
    await fireEvent.press(await screen.findByRole('checkbox', { name: second.name_tr }));
    await fireEvent.press(screen.getByRole('button', { name: t('common.continue') }));
    expect(write).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
    expect(getSession().selected).toEqual([first.condition_id]);
    expect(screen.getByRole('button', { name: t('common.continue') })).toBeDisabled();

    await act(async () => { rejectWrite(new Error('cannot write')); });
    expect(await screen.findByText(t('profile.storageWriteError'))).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: second.name_tr, checked: true })).toBeTruthy();
    expect(onContinue).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: t('common.continue') }));
    expect(getSession().selected).toEqual([first.condition_id, second.condition_id]);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('discards a draft on "back" and restores the last saved choices on reopening', async () => {
    const storage = createMemoryProfileStorage([first.condition_id]);
    const client = createMockClient({ delayMs: 0 });
    const onBack = jest.fn();
    updateSession({ selected: [first.condition_id] });
    const editor = render(<ProfileScreen client={client} storage={storage} onContinue={jest.fn()} onBack={onBack} />);
    await fireEvent.press(await screen.findByRole('checkbox', { name: second.name_tr }));
    await fireEvent.press(screen.getByRole('button', { name: t('common.back') }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(storage.saved).toEqual([]);
    expect(getSession().selected).toEqual([first.condition_id]);
    editor.unmount();
    render(<ProfileScreen client={client} storage={storage} onContinue={jest.fn()} />);
    expect(await screen.findByRole('checkbox', { name: second.name_tr, checked: false })).toBeTruthy();
  });

  it('explains inactive rules once and keeps the short tag on each selectable row', async () => {
    await render(
      <ProfileScreen client={createMockClient({ delayMs: 0 })} storage={createMemoryProfileStorage()} onContinue={jest.fn()} />,
    );
    await screen.findByRole('checkbox', { name: first.name_tr });
    const withoutRules = fixture.conditions.filter((c) => c.active_rules === 0).length;
    expect(screen.getAllByText(t('conditions.noActiveRules'))).toHaveLength(withoutRules);
    expect(screen.getAllByText(t('conditions.noRulesSummary', { count: withoutRules }))).toHaveLength(1);
    await fireEvent.press(screen.getByRole('checkbox', { name: first.name_tr }));
    expect(screen.getByRole('checkbox', { name: first.name_tr }).props.accessibilityState).toMatchObject({ checked: true });
  });

  it('restores the saved selection and drops ids the API no longer lists when continuing, with a notice', async () => {
    const storage = createMemoryProfileStorage([first.condition_id, 'eski_durum']);
    await render(<ProfileScreen client={createMockClient({ delayMs: 0 })} storage={storage} onContinue={jest.fn()} />);
    const box = await screen.findByRole('checkbox', { name: first.name_tr });
    expect(box.props.accessibilityState).toMatchObject({ checked: true });
    expect(await screen.findByText(t('profile.removed', { count: 1 }))).toBeTruthy();
    expect(storage.saved).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: t('common.continue') }));
    expect(storage.saved.at(-1)).toEqual([first.condition_id]);
    expect(getSession().selected).toEqual([first.condition_id]);
  });

  it('uses the bundled list on the first offline launch, with the same names and ids as the CSV', async () => {
    const storage = createMemoryProfileStorage();
    const onContinue = jest.fn();
    await render(
      <ProfileScreen
        client={createMockClient({ delayMs: 100, mode: 'error' })}
        storage={storage}
        onContinue={onContinue}
      />,
    );
    expect(screen.getByLabelText(t('conditions.loading'))).toBeTruthy();
    await screen.findByText('Bağlantı yok. Telefondaki listeyi gösteriyoruz.');
    await fireEvent.press(screen.getByRole('button', { name: 'Gıda alerjisi' }));
    const records = readFileSync(resolve(__dirname, '../../data/kurallar/durumlar.csv'), 'utf8').trim().split(/\r?\n/).slice(1);
    const conditions = records.map((row) => row.split(',', 2));
    expect(screen.getAllByRole('checkbox').map(({ props }) => props.accessibilityLabel).sort())
      .toEqual(conditions.map(([, name]) => name).sort());
    for (const [, name] of conditions) await fireEvent.press(screen.getByRole('checkbox', { name }));
    await fireEvent.press(screen.getByRole('button', { name: t('common.continue') }));
    expect(storage.saved).toEqual([conditions.map(([id]) => id)]);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('replaces the bundled list with the authoritative list on retry', async () => {
    const storage = createMemoryProfileStorage(['colyak']);
    const onContinue = jest.fn();
    const client = createMockClient({ delayMs: 0 });
    const real = await client.listConditions();
    jest.spyOn(client, 'listConditions')
      .mockRejectedValueOnce(new ApiError('network', 'offline'))
      .mockResolvedValueOnce({ ...real, conditions: [second] });
    await render(<ProfileScreen client={client} storage={storage} onContinue={onContinue} />);
    expect(await screen.findByRole('checkbox', { name: 'Çölyak', checked: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('common.retry') }));
    const diyabet = await screen.findByRole('checkbox', { name: second.name_tr });
    expect(screen.queryByRole('checkbox', { name: 'Çölyak' })).toBeNull();
    expect(screen.getByRole('button', { name: t('common.continue') })).toBeDisabled();
    await fireEvent.press(diyabet);
    await fireEvent.press(screen.getByRole('button', { name: t('common.continue') }));
    expect(storage.saved).toEqual([[second.condition_id]]);
  });

  it('on a network error keeps showing the last successful list with a "could not update" note', async () => {
    updateSession({ catalog: fixture.conditions });
    await render(
      <ProfileScreen
        client={createMockClient({ delayMs: 0, mode: 'error' })}
        storage={createMemoryProfileStorage()}
        onContinue={jest.fn()}
      />,
    );
    expect(await screen.findByText(t('profile.staleList'))).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: first.name_tr })).toBeTruthy();
  });

  it('shows the empty state', async () => {
    await render(
      <ProfileScreen
        client={createMockClient({ delayMs: 0, mode: 'empty' })}
        storage={createMemoryProfileStorage()}
        onContinue={jest.fn()}
      />,
    );
    expect(await screen.findByText(t('conditions.empty'))).toBeTruthy();
  });

  it('never sends the profile to the server: listing conditions is the only call', async () => {
    const base = createMockClient({ delayMs: 0 });
    const client: ApiClient = { listConditions: jest.fn(base.listConditions), createAnalysis: jest.fn(base.createAnalysis) };
    await render(<ProfileScreen client={client} storage={createMemoryProfileStorage()} onContinue={jest.fn()} />);
    await fireEvent.press(await screen.findByRole('checkbox', { name: first.name_tr }));
    expect(client.listConditions).toHaveBeenCalledWith();
    expect(client.createAnalysis).not.toHaveBeenCalled();
  });

  it('review finding: "continue" stays disabled when the refreshed list is unusable (empty or non-network error)', async () => {
    updateSession({ catalog: fixture.conditions });
    const storage = createMemoryProfileStorage([first.condition_id]);
    await render(<ProfileScreen client={createMockClient({ delayMs: 0, mode: 'empty' })} storage={storage} onContinue={jest.fn()} />);
    await screen.findByText(t('conditions.empty'));
    expect(screen.getByRole('button', { name: t('common.continue') }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('review finding: each row names the nutrition values it needs (07 §2 note 2)', async () => {
    await render(
      <ProfileScreen client={createMockClient({ delayMs: 0 })} storage={createMemoryProfileStorage()} onContinue={jest.fn()} />,
    );
    await screen.findByRole('checkbox', { name: first.name_tr });
    const hints = screen.getAllByRole('checkbox').map((box) => box.props.accessibilityHint as string);
    expect(hints.filter((hint) => hint.includes('Besin değeri ister: şeker'))).toHaveLength(1);
    expect(hints.filter((hint) => hint.includes('Besin değeri ister: tuz'))).toHaveLength(2);
  });

  it('warns about milk allergy only while lactose is chosen', async () => {
    await render(
      <ProfileScreen client={createMockClient({ delayMs: 0 })} storage={createMemoryProfileStorage()} onContinue={jest.fn()} />,
    );
    const lactose = await screen.findByRole('checkbox', { name: 'Laktoz intoleransı' });
    expect(screen.queryByText(t('condition.note.laktoz_intoleransi'))).toBeNull();
    await fireEvent.press(lactose);
    expect(screen.getByText(t('condition.note.laktoz_intoleransi'))).toBeTruthy();
  });

  it('asks about the person by name', async () => {
    updateSession({ personName: 'Elif' });
    await render(
      <ProfileScreen client={createMockClient({ delayMs: 0 })} storage={createMemoryProfileStorage()} onContinue={jest.fn()} />,
    );
    expect(screen.getByRole('header', { name: 'Elif neye dikkat ediyor?' })).toBeTruthy();
    await screen.findByRole('checkbox', { name: first.name_tr });
  });

  it('keeps saved selections while the bundled list is shown', async () => {
    const storage = createMemoryProfileStorage([first.condition_id]);
    await render(<ProfileScreen client={createMockClient({ delayMs: 0, mode: 'error' })} storage={storage} onContinue={jest.fn()} />);
    expect(await screen.findByRole('checkbox', { name: first.name_tr, checked: true })).toBeTruthy();
    expect(screen.queryByText(t('profile.selectFirst'))).toBeNull();
    expect(getSession().selected).toEqual([first.condition_id]);
    expect(storage.saved).toEqual([]);
  });
});
