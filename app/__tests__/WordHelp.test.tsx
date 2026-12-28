import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import { createHttpClient } from '../src/api/http';
import type { AnalysisResponse } from '../src/api/types';
import { forgetWords, Misread, unreadWords, useWords, WordMeanings } from '../src/features/results/WordHelp';
import { t } from '../src/i18n';

const client = (explainWords: ApiClient['explainWords']): ApiClient => ({ explainWords, listConditions: jest.fn(), createAnalysis: jest.fn() });
const meaning = { word: 'Weizenmehl', known: true, language_tr: 'Almanca', name_tr: 'buğday unu', what_tr: 'Buğdayın öğütülmüş hâli.' };
function WordHelp({ words: asked, client: api, fix = { label: 'Tekrar çek', onPress: jest.fn() } }: { words: string[]; client: ApiClient; fix?: { label: string; onPress: () => void } }) {
  const found = useWords(asked, api);
  return <><Misread misread={found.misread} fix={fix} /><WordMeanings known={found.known} /></>;
}

const words = (...names: string[]) => names;

beforeEach(forgetWords);

it('says what the words mean without being asked, and sends the words alone', async () => {
  const explain = jest.fn().mockResolvedValue([meaning]);
  const view = await render(<WordHelp words={words('Weizenmehl')} client={client(explain)} />);
  await waitFor(() => expect(screen.getByText('Buğday unu')).toBeTruthy());
  expect(explain.mock.calls).toEqual([[['Weizenmehl']]]);
  expect(screen.getByText('Weizenmehl · Almanca')).toBeTruthy();
  expect(screen.getByText(t('words.note'))).toBeTruthy();
  await view.unmount();
  await render(<WordHelp words={words('Weizenmehl')} client={client(explain)} />);
  expect(screen.getByText('Buğday unu')).toBeTruthy();
  expect(explain).toHaveBeenCalledTimes(1);
});

it('a word without a meaning was misread: it gets a way to fix it, not a confession', async () => {
  const explain = jest.fn().mockResolvedValue([{ word: 'tadetz', known: false }]);
  const onPress = jest.fn();
  await render(<WordHelp words={words('tadetz')} client={client(explain)} fix={{ label: 'Tekrar çek', onPress }} />);
  await waitFor(() => expect(screen.getByTestId('misread')).toBeTruthy());
  expect(screen.queryByTestId('word-help')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tekrar çek' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('a failure shows nothing', async () => {
  const explain = jest.fn().mockRejectedValue(new Error('x'));
  await render(<WordHelp words={words('Weizenmehl')} client={client(explain)} />);
  await waitFor(() => expect(screen.queryByTestId('word-help')).toBeNull());
  expect(explain).toHaveBeenCalledTimes(1);
});

it('is not there without unread words or without the service', async () => {
  await render(<WordHelp words={[]} client={client(jest.fn())} />);
  expect(screen.queryByTestId('word-help')).toBeNull();
  await render(<WordHelp words={words('x')} client={client(undefined)} />);
  expect(screen.queryByTestId('word-help')).toBeNull();
});

it('takes the unread words while a result is unsettled, whatever kept it open', () => {
  const mention = (id: string, raw: string, method: string) => ({ id, raw, match: { method } });
  const response = {
    mentions: [mention('1', 'Weizenmehl', 'unknown'), mention('2', '12 %', 'unknown'), mention('3', 'sekr', 'fuzzy')],
    // The answer of the service for coeliac disease: the rule left it open, so no word is named as the cause.
    results: [{ outcome: 'UNVERIFIED', unknown_mentions: [] }],
  } as unknown as AnalysisResponse;
  expect(unreadWords(response)).toEqual(['Weizenmehl']);
  const settled = { ...response, results: [{ outcome: 'NOT_SUITABLE' }] } as unknown as AnalysisResponse;
  expect(unreadWords(settled)).toEqual([]);
});

it('refuses an answer about other words', async () => {
  const fetchImpl = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ words: [{ word: 'başka', known: true }] }) });
  const http = createHttpClient({ baseUrl: 'http://localhost:8000', fetchImpl });
  await expect(http.explainWords!(['Weizenmehl'])).rejects.toMatchObject({ kind: 'invalid_response' });
  expect(fetchImpl.mock.calls[0][1].body).toBe('{"words":["Weizenmehl"]}');
});
