import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import type { AnalysisResponse } from '../src/api/types';
import { TripShelf } from '../src/features/pantry/TripShelf';
import { readyPeople } from '../src/state/people';
import { getSession, resetSession, startFromRecord, updateSession } from '../src/state/session';
import { clearTrip, rememberOpen } from '../src/state/trip';

const people = [
  { id: '1', name: 'Ben', color: '#FFD84A', conditions: ['colyak'] },
  { id: '2', name: 'Babam', color: '#F2A58E', conditions: ['diyabet'] },
];
const result = (condition_id: string, outcome: string) => ({ condition_id, condition_name_tr: condition_id, outcome, outcome_label_tr: outcome, reasons: [], coverage: { note_tr: '', active_rules: 1 } });
const client = {
  createAnalysis: jest.fn().mockResolvedValue({
    request_id: 'r', versions: {}, mentions: [], disclaimer: 'x', results: [result('colyak', 'NOT_SUITABLE'), result('diyabet', 'NO_ISSUE_FOUND')],
  } as unknown as AnalysisResponse),
} as unknown as ApiClient;

beforeEach(() => {
  resetSession();
  clearTrip();
  updateSession({ people, personId: '2', personName: 'Babam', selected: ['diyabet'] });
  startFromRecord({ barcode: '8690000000017', name: 'Yulaf', brand: null, ingredients_text: 'Yulaf.', label: { seen_on: null, source: 'off-turkiye', url: 'https://example.org' } } as never);
  rememberOpen();
});

it('opens a product on the person its row warns about', async () => {
  const onOpen = jest.fn();
  await render(<TripShelf people={readyPeople(getSession())} client={client} onOpen={onOpen} />);
  await waitFor(() => expect(screen.getByTestId('trip-item').props.accessibilityLabel).toContain('Ben'));
  await fireEvent.press(screen.getByTestId('trip-item'));
  expect(getSession().personId).toBe('1');
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it('stays with the one person the list is filtered to', async () => {
  updateSession({ personId: '1', personName: 'Ben', selected: ['colyak'] });
  await render(<TripShelf people={[people[1]]} client={client} onOpen={jest.fn()} />);
  await fireEvent.press(screen.getByTestId('trip-item'));
  expect(getSession().personId).toBe('2');
});
