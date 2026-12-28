import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import { createHttpClient } from '../src/api/http';
import type { AnalysisResponse } from '../src/api/types';
import { forgetWords, unreadWords, WordHelp } from '../src/features/results/WordHelp';
import { t } from '../src/i18n';

const client = (explainWords: ApiClient['explainWords']): ApiClient => ({ explainWords, listConditions: jest.fn(), createAnalysis: jest.fn() });
const meaning = { word: 'Weizenmehl', known: true, language_tr: 'Almanca', name_tr: 'buğday unu', what_tr: 'Buğdayın öğütülmüş hâli.' };
const ask = () => fireEvent.press(screen.getByRole('button', { name: t('words.ask') }));

beforeEach(forgetWords);

it('asks only when told to, sends the words alone, and says that the result did not change', async () => {
  const explain = jest.fn().mockResolvedValue([meaning, { word: 'vanilinka', known: false }]);
  const view = await render(<WordHelp words={['Weizenmehl', 'vanilinka']} client={client(explain)} />);
  expect(explain).not.toHaveBeenCalled();
  await ask();
  await waitFor(() => expect(screen.getByText('buğday unu')).toBeTruthy());
  expect(explain.mock.calls).toEqual([[['Weizenmehl', 'vanilinka']]]);
  expect(screen.getByText('Weizenmehl · Almanca')).toBeTruthy();
  expect(screen.getByText(t('words.unknown'))).toBeTruthy();
  expect(screen.getByText(t('words.note'))).toBeTruthy();
  await view.unmount();
  await render(<WordHelp words={['Weizenmehl']} client={client(explain)} />);
  expect(screen.getByText('buğday unu')).toBeTruthy();
  expect(explain).toHaveBeenCalledTimes(1);
});

it('a failure leaves the result alone and can be tried again', async () => {
  const explain = jest.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue([meaning]);
  await render(<WordHelp words={['Weizenmehl']} client={client(explain)} />);
  await ask();
  await waitFor(() => expect(screen.getByText(t('words.failed'))).toBeTruthy());
  await fireEvent.press(screen.getByRole('button', { name: t('common.retry') }));
  await waitFor(() => expect(screen.getByText('buğday unu')).toBeTruthy());
});

it('is not there without unread words or without the service', async () => {
  await render(<WordHelp words={[]} client={client(jest.fn())} />);
  expect(screen.queryByTestId('word-help')).toBeNull();
  await render(<WordHelp words={['x']} client={client(undefined)} />);
  expect(screen.queryByTestId('word-help')).toBeNull();
});

it('takes only the unread words of an unsettled result', () => {
  const mention = (id: string, raw: string, method: string) => ({ id, raw, match: { method } });
  const response = {
    mentions: [mention('1', 'Weizenmehl', 'unknown'), mention('2', '12 %', 'unknown'), mention('3', 'sekr', 'fuzzy'), mention('4', 'Zucker', 'unknown')],
    results: [{ outcome: 'UNVERIFIED', unknown_mentions: ['1', '2', '3'] }, { outcome: 'NOT_SUITABLE', unknown_mentions: ['4'] }],
  } as unknown as AnalysisResponse;
  expect(unreadWords(response)).toEqual(['Weizenmehl']);
});

it('refuses an answer about other words', async () => {
  const fetchImpl = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ words: [{ word: 'başka', known: true }] }) });
  const http = createHttpClient({ baseUrl: 'http://localhost:8000', fetchImpl });
  await expect(http.explainWords!(['Weizenmehl'])).rejects.toMatchObject({ kind: 'invalid_response' });
  expect(fetchImpl.mock.calls[0][1].body).toBe('{"words":["Weizenmehl"]}');
});
