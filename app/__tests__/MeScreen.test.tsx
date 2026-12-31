import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import { ApiError } from '../src/api/errors';
import { createMockClient } from '../src/api/mock';
import conditions from '../src/api/mock/conditions.json';
import { MeScreen } from '../src/features/me/MeScreen';
import { evaluator } from '../src/features/pantry/evaluations';
import { connectPantry, getPantry } from '../src/features/pantry/pantry';
import { createPantry } from '../src/features/pantry/pantryStore';
import { t } from '../src/i18n';
import { resetSession, updateSession } from '../src/state/session';
import { clearTrip } from '../src/state/trip';
import { memoryFiles } from './memoryPantryFiles';

const people = [
  { id: '1', name: null, color: '#FFD84A', conditions: ['colyak'] },
  { id: '2', name: 'Annem', color: '#F2A58E', conditions: ['diyabet'] },
  { id: '3', name: 'Elif', color: '#A9B8FF', conditions: [] },
];
const props = () => ({ onSection: jest.fn(), onScan: jest.fn(), onPerson: jest.fn(), onHistory: jest.fn(), onWords: jest.fn(), onSettings: jest.fn(), onOutcomes: jest.fn() });
const client = (): ApiClient => createMockClient({ delayMs: 0, mode: 'reviewed' });
const product = { name: 'Bisküvi', shelf: 'buy', ingredientsText: 'Buğday unu', basis: 'per_100g', nutrition: {}, complete: true } as const;

beforeEach(() => {
  resetSession();
  clearTrip();
  evaluator.forget();
  connectPantry(createPantry(memoryFiles().api));
  updateSession({ people, personId: '1', selected: ['colyak'], catalog: conditions.conditions });
});

describe('"Profil"', () => {
  it('shows whose phone this is, and the others at home below', async () => {
    const handlers = props();
    await render(<MeScreen client={client()} {...handlers} />);
    await fireEvent.press(screen.getByRole('button', { name: t('me.editLabel', { name: t('who.selfShort') }) }));
    expect(handlers.onPerson).toHaveBeenCalledWith('1');
    await fireEvent.press(screen.getByRole('button', { name: /^Annem\./ }));
    expect(handlers.onPerson).toHaveBeenLastCalledWith('2');
    await fireEvent.press(screen.getByRole('button', { name: t('me.family') }));
    expect(handlers.onSection).toHaveBeenCalledWith('family');
  });

  it('says that the numbers are not complete while products wait for an answer', async () => {
    await getPantry().add(product);
    const slow = client();
    const response = await slow.createAnalysis({ ingredients_text: 'x', conditions: ['colyak', 'diyabet'] });
    let answer!: () => void;
    slow.createAnalysis = () => new Promise((done) => { answer = () => done(response); });
    await render(<MeScreen client={slow} {...props()} />);
    expect(await screen.findByText(t('list.waiting', { count: 1 }))).toBeTruthy();
    await act(async () => answer());
    await waitFor(() => expect(screen.queryByText(t('list.waiting', { count: 1 }))).toBeNull());
    expect(screen.getByRole('button', { name: `${t('outcome.NOT_SUITABLE')}. ${t('history.count', { count: 1 })}` })).toBeTruthy();
  });

  it('does not let four zeros without a connection read as "nothing was found"', async () => {
    await getPantry().add(product);
    const offline = { ...client(), createAnalysis: async () => { throw new ApiError('network', 'x'); } };
    await render(<MeScreen client={offline} {...props()} />);
    expect(await screen.findByText(t('me.unanswered', { count: 1 }))).toBeTruthy();
  });
});
