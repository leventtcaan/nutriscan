import { fireEvent, render, screen } from '@testing-library/react-native';
import { TextScreen } from '../src/features/review/TextScreen';
import type { ScannedLabel } from '../src/features/scan/types';
import { t } from '../src/i18n';
import { getSession, resetSession, startFromLabel, unreadLines, updateSession } from '../src/state/session';

const label: ScannedLabel = {
  photo: { uri: 'file:///a.jpg', width: 10, height: 20 }, lines: [], ingredientsText: 'Buğday unu, şeker', nutrition: {},
  basis: 'per_100g', complete: true,
};

beforeEach(() => resetSession());

const input = () => screen.getByLabelText(t('text.label'));
const submit = (key: 'text.submit' | 'text.submitChecked' = 'text.submit') => fireEvent.press(screen.getByRole('button', { name: t(key) }));

async function open() {
  const onSubmit = jest.fn();
  const view = await render(<TextScreen onSubmit={onSubmit} onBack={jest.fn()} />);
  return { onSubmit, view };
}

function withUnknownMention() {
  const analysis = JSON.parse(JSON.stringify(require('../src/api/mock/analysis-reviewed.json')));
  analysis.mentions.push({ id: 'm9', raw: 'xyzabc', normalized: 'xyzabc', kind: 'ingredient', parent_id: null, match: { method: 'unknown' } });
  analysis.results[0].unknown_mentions = ['m9'];
  updateSession({ analysis });
}

describe('TextScreen (07 §3 Düzeltme)', () => {
  it('empty: says what is missing instead of asking the service', async () => {
    const { onSubmit } = await open();
    await submit();
    expect(screen.getByText(t('text.empty'))).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    await fireEvent.changeText(input(), 'süt');
    expect(screen.queryByText(t('text.empty'))).toBeNull();
  });

  it('typed text lands in the in-memory draft on submit, line breaks included', async () => {
    const { onSubmit } = await open();
    await fireEvent.changeText(input(), 'İçindekiler: buğday unu\nşeker');
    await submit();
    expect(getSession().draft.ingredientsText).toBe('İçindekiler: buğday unu\nşeker');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('text over 8000 characters is reported, never cut silently', async () => {
    const { onSubmit } = await open();
    await fireEvent.changeText(input(), 'a'.repeat(8001));
    expect(input().props.maxLength).toBeUndefined();
    await submit();
    expect(screen.getByText(t('text.tooLong'))).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps the draft, and text that was not submitted, when the screen is opened again', async () => {
    startFromLabel(label);
    const { view } = await open();
    expect(input().props.defaultValue).toBe('Buğday unu, şeker');
    await fireEvent.changeText(input(), 'Buğday unu, şeker, süt');
    await view.unmount();
    expect(getSession().draft.ingredientsText).toBe('Buğday unu, şeker');
    await open();
    expect(input().props.defaultValue).toBe('Buğday unu, şeker, süt');
  });

  it('typing does not touch the shared state, so no other screen redraws on a key', async () => {
    startFromLabel(label);
    await open();
    const before = getSession();
    await fireEvent.changeText(input(), 'Buğday');
    await fireEvent.changeText(input(), 'Buğday u');
    expect(getSession()).toBe(before);
  });

  it('unread lines: asks to compare with the pack; submitting is the confirmation', async () => {
    startFromLabel({ ...label, complete: false });
    const { onSubmit } = await open();
    expect(screen.getByText(t('text.unread'))).toBeTruthy();
    expect(unreadLines(getSession())).toBe(true);
    await submit('text.submitChecked');
    expect(onSubmit).toHaveBeenCalled();
    expect(unreadLines(getSession())).toBe(false);
  });

  it('lists the unknown mentions of the last answer and moves to one on tap', async () => {
    withUnknownMention();
    await open();
    expect(screen.getByText(t('text.unknownMentions'))).toBeTruthy();
    const chip = screen.getByRole('button', { name: t('text.unknownEdit', { mention: 'xyzabc' }) });
    expect(chip).toHaveTextContent('xyzabc');
    await fireEvent.press(chip);
  });

  it('no unknown-mention line without unknown mentions', async () => {
    await open();
    expect(screen.queryByText(t('text.unknownMentions'))).toBeNull();
  });
});
