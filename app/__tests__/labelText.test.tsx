import { fireEvent, render, screen } from '@testing-library/react-native';
import type { KnownProduct } from '../src/api/types';
import { LabelText } from '../src/features/results/LabelText';
import { t } from '../src/i18n';

const word = (raw: string) => ({ raw, name: raw, outcome: 'NOT_SUITABLE' as const, tag: null });
const record = {
  ingredients_text: 'YULAF EZMESİ 8 690526 İçindekiler: Yulaf Ezmesi (Gluten). AZ Tarkibi: yulaf, yumurta. Adres: Eskişehir',
  shown_text: 'Yulaf Ezmesi (Gluten).', pack_statements: ['Eser miktarda süt içerebilir.', 'x'.repeat(200)],
} as KnownProduct;

it('shows the list of a pasted pack and its warnings, not the address', async () => {
  await render(<LabelText text="unused" words={[word('Gluten'), word('süt')]} record={record} />);
  expect(screen.getByTestId('label-text')).toHaveTextContent('Yulaf Ezmesi (Gluten).');
  expect(screen.getByText('Eser miktarda süt içerebilir.')).toBeTruthy();
  expect(screen.queryByText(/Eskişehir|xxx/)).toBeNull();
  expect(screen.queryByTestId('elsewhere')).toBeNull();
});

it('names what decided the result when it stands outside the list', async () => {
  await render(<LabelText text="unused" words={[word('yumurta')]} record={record} />);
  expect(screen.getByTestId('elsewhere')).toHaveTextContent(t('product.elsewhere', { words: 'yumurta' }));
});

it('folds a long list', async () => {
  await render(<LabelText text={'şeker, '.repeat(80)} words={[]} record={null} />);
  expect(screen.getByTestId('label-text').props.numberOfLines).toBe(6);
  await fireEvent.press(screen.getByText(t('product.textMore')));
  expect(screen.getByTestId('label-text').props.numberOfLines).toBeUndefined();
});
