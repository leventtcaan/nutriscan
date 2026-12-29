import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AnalysisResponse, KnownProduct } from '../src/api/types';
import { Ingredients } from '../src/features/results/Ingredients';
import { t } from '../src/i18n';

const labels: Record<string, { text: string; mentions: AnalysisResponse['mentions'] }> = require('./analysedLabels.json');
const word = (raw: string) => ({ raw, name: raw, outcome: 'NOT_SUITABLE' as const, tag: null });
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

it('shows a list instead of the text as it was read, and the text on request', async () => {
  await render(<Ingredients {...labels.kek} words={[]} />);
  expect(screen.queryByTestId('label-text')).toBeNull();
  expect(screen.getAllByTestId('ingredient')).toHaveLength(10);
  await press(t('ingredients.raw'));
  expect(screen.getByTestId('label-text')).toHaveTextContent(/Kek % 85 \[Buğday Unu/);
});

it('keeps what decided the result among the first rows, however far down the label it stands', async () => {
  await render(<Ingredients {...labels.kek} words={[word('Potasyum Sortat')]} />);
  expect(screen.getAllByTestId('ingredient')).toHaveLength(11);
  expect(screen.getByLabelText(`${t('outcome.NOT_SUITABLE')}. Potasyum sorbat`)).toBeTruthy();
});

it('opens the whole list and closes it again', async () => {
  await render(<Ingredients {...labels.muzlu} words={[]} />);
  await press(t('ingredients.all', { count: 16 }));
  expect(screen.getAllByTestId('ingredient')).toHaveLength(16);
  await press(t('product.textLess'));
  expect(screen.getAllByTestId('ingredient')).toHaveLength(10);
});

it('counts what it could not recognise', async () => {
  await render(<Ingredients {...labels.muzlu} words={[]} />);
  expect(screen.queryByTestId('unread')).toBeNull();
  await press(t('ingredients.unread', { count: 3 }));
  expect(screen.getByTestId('unread')).toHaveTextContent(/Ayçiçek Pamuk/);
});

it('falls back to the words of the label when nothing was recognised', async () => {
  await render(<Ingredients text="Lorem ipsum" mentions={[]} words={[]} />);
  expect(screen.getByTestId('label-text')).toHaveTextContent('Lorem ipsum');
  expect(screen.queryByRole('button')).toBeNull();
});

it('leaves the address on a pasted pack out, also of the text on request', async () => {
  const record = { ingredients_text: labels.sos.text, shown_text: 'Glikoz şurubu, su', pack_statements: ['Eser miktarda gluten içerebilir.'], label: { seen_on: '2026-08-01', source: 'off-turkiye', url: null } } as KnownProduct;
  await render(<Ingredients {...labels.sos} words={[word('soya proteini')]} record={record} />);
  expect(screen.getByTestId('elsewhere')).toHaveTextContent(t('product.elsewhere', { words: 'soya proteini' }));
  expect(screen.getByTestId('traces')).toHaveTextContent(/gluten/);
  await press(t('record.from', { name: t('source.off') }));
  expect(screen.queryByText(/muhafaza/)).toBeNull();
});
