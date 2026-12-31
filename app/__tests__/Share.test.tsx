import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { createMockClient } from '../src/api/mock';
import conditions from '../src/api/mock/conditions.json';
import { evaluator } from '../src/features/pantry/evaluations';
import { connectPantry, getPantry } from '../src/features/pantry/pantry';
import { createPantry, type NewProduct } from '../src/features/pantry/pantryStore';
import { CARD_LANGUAGES, FOODS, isFood } from '../src/features/share/cardLanguages';
import { CardScreen } from '../src/features/share/CardScreen';
import { ListScreen } from '../src/features/share/ListScreen';
import { t } from '../src/i18n';
import { findForbidden } from '../src/i18n/forbidden';
import tr from '../src/i18n/tr.json';
import { resetSession, updateSession } from '../src/state/session';
import { memoryFiles } from './memoryPantryFiles';
import { clearTrip } from '../src/state/trip';

const mockFiles = new Set<string>();
const mockMove = { fails: false };
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/'); }
    get exists() { return mockFiles.has(this.uri); }
    move(to: File) { if (mockMove.fails) throw new Error('disk'); if (to.exists) throw new Error('exists'); mockFiles.delete(this.uri); mockFiles.add(to.uri); }
    delete() { mockFiles.delete(this.uri); }
  }
  class Directory {
    uri: string;
    constructor(...parts: { uri: string }[] | string[]) { this.uri = new File(...parts).uri; }
    create() {}
    delete() { for (const uri of [...mockFiles]) if (uri.startsWith(`${this.uri}/`)) mockFiles.delete(uri); }
  }
  return { File, Directory, Paths: { cache: { uri: 'file:///cache' } } };
});

jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));

const people = [
  { id: '1', name: 'Elif', color: '#FFD84A', conditions: ['colyak'] },
  { id: '2', name: 'Annem', color: '#F2A58E', conditions: ['diyabet', 'laktoz_intoleransi'] },
];
const product: NewProduct = {
  name: 'Yoğurt', shelf: 'buy', ingredientsText: 'Süt', basis: 'per_100g', nutrition: {}, complete: true,
};
const client = () => ({ ...createMockClient({ delayMs: 0, mode: 'reviewed' }), testRules: true });

beforeEach(() => {
  resetSession();
  clearTrip();
  evaluator.forget();
  connectPantry(createPantry(memoryFiles().api));
  updateSession({ people, personId: '1', personName: 'Elif', selected: ['colyak'], catalog: conditions.conditions });
  jest.mocked(captureRef).mockReset().mockImplementation(async () => { mockFiles.add('file:///tmp/D5B3.png'); return 'file:///tmp/D5B3.png'; });
  mockFiles.clear();
  mockMove.fails = false;
});
afterEach(() => jest.restoreAllMocks());

describe('the card', () => {
  const speak = async (languageTr: string) => {
    await fireEvent.press(screen.getByRole('button', { name: /^Kartın dili/ }));
    await fireEvent.press(screen.getByRole('radio', { name: languageTr }));
  };

  it('speaks Turkish first, and another language without any connection', async () => {
    await render(<CardScreen id="1" onClose={jest.fn()} />);
    expect(screen.getByText('Merhaba, ben Elif.')).toBeTruthy();
    expect(screen.getByRole('header', { name: t('card.colyak.tr') })).toBeTruthy();
    await speak('Yunanca');
    expect(screen.getByText('Κοιλιοκάκη')).toBeTruthy();
    expect(screen.getByText(/σιτάρι/)).toBeTruthy();
    expect(screen.queryByText(t('card.colyak.tr'))).toBeNull();
    // Not her name: a stranger needs the food, not who she is.
    expect(screen.queryByText(/Elif/)).toBeNull();
  });

  it('brings the kitchen\'s answer back in Turkish and never turns it into a result', async () => {
    await render(<CardScreen id="1" onClose={jest.fn()} />);
    await speak('Yunanca');
    expect(screen.queryByText(t('kitchen.reply'))).toBeNull();
    // "Ναι" sounds like a no to a Turkish ear; it means yes.
    await fireEvent.press(screen.getByTestId('inside-yes'));
    expect(screen.getByTestId('inside-yes').props.accessibilityState.checked).toBe(true);
    expect(screen.getByText(t('kitchen.inside.yes'))).toBeTruthy();
    expect(screen.getByText(t('kitchen.notChecked'))).toBeTruthy();
    // Half an answer must not look like a whole one.
    expect(screen.getByText(t('kitchen.touch.open'))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('touch-unsure'));
    expect(screen.getByText(t('kitchen.touch.unsure'))).toBeTruthy();
    expect(screen.queryByText(/Engel bulunmadı|Uygun/)).toBeNull();
    // The next dish must not start with the last one's answers.
    await fireEvent.press(screen.getByRole('button', { name: t('kitchen.again') }));
    expect(screen.queryByText(t('kitchen.reply'))).toBeNull();
    await fireEvent.press(screen.getByTestId('inside-no'));
    expect(screen.getByTestId('inside-no').props.accessibilityLabel).toMatch(/^Όχι\. Περιέχει/);
    // Looking at the languages and going back loses nothing; another language starts over.
    await fireEvent.press(screen.getByRole('button', { name: /^Kartın dili/ }));
    await fireEvent.press(screen.getByRole('button', { name: /^Kartın dili/ }));
    expect(screen.getByText(t('kitchen.inside.no'))).toBeTruthy();
    await speak('Almanca');
    expect(screen.queryByText(t('kitchen.reply'))).toBeNull();
  });

  it('says in Turkish what a card in another language leaves out', async () => {
    await render(<CardScreen id="2" onClose={jest.fn()} />);
    await speak('Almanca');
    // An intolerance depends on the amount: a question, never "must not eat".
    expect(screen.getByRole('header', { name: 'Ich habe eine Laktoseintoleranz.' })).toBeTruthy();
    expect(screen.queryByText('Darf nicht essen:')).toBeNull();
    expect(screen.getByText(t('card.draftOne'))).toBeTruthy();
    expect(screen.getByText(t('card.notThere', { names: 'Diyabet' }))).toBeTruthy();
    await speak('İngilizce');
    expect(screen.getByRole('header', { name: 'I need to limit sugar.' })).toBeTruthy();
  });

  it('does not introduce a relative by the word the family uses', async () => {
    await render(<CardScreen id="2" onClose={jest.fn()} />);
    expect(screen.queryByText(/ben Annem/)).toBeNull();
    expect(screen.getByRole('header', { name: t('card.diyabet.tr') })).toBeTruthy();
    expect(screen.getByRole('header', { name: t('card.laktoz_intoleransi.tr') })).toBeTruthy();
  });

  it('works for a condition this version does not know, and does not pretend to translate it', async () => {
    updateSession({
      people: [{ ...people[0], conditions: ['kivi_alerjisi'] }],
      catalog: [{ ...conditions.conditions[0], condition_id: 'kivi_alerjisi', name_tr: 'Kivi alerjisi' }],
    });
    await render(<CardScreen id="1" onClose={jest.fn()} />);
    expect(screen.getByRole('header', { name: 'Kivi alerjisi' })).toBeTruthy();
    await speak('İngilizce');
    expect(screen.getByText(t('card.notThere', { names: 'Kivi alerjisi' }))).toBeTruthy();
  });

  it('has something to say for every condition it knows, in every language', () => {
    const known = [...new Set(Object.keys(tr).flatMap((key) => /^card\.(\w+)\.tr$/.exec(key)?.[1] ?? []))];
    expect(known).toHaveLength(19);
    for (const id of known) expect(tr).toHaveProperty([`card.${id}.moreTr`]);
    const [english, ...rest] = CARD_LANGUAGES;
    expect(known.filter((id) => !isFood(id) && !english.sentences[id])).toEqual([]);
    for (const language of [english, ...rest]) {
      expect(language.sentences.laktoz_intoleransi).toHaveLength(2);
      expect(Object.keys(language.foods).sort()).toEqual([...FOODS].sort());
      const texts = [...Object.values(language.foods), ...Object.values(language.answers), language.inside, language.touch, language.mustNot];
      expect(texts.filter((text) => !text.trim())).toEqual([]);
      expect(new Set(Object.values(language.foods)).size).toBe(FOODS.length);
      // All eight nuts of Annex II: one that is missing reads as allowed.
      expect(language.foods.sert_kabuklu_alerjisi.split(',')).toHaveLength(8);
    }
  });

  it('still names a condition it does not know after an offline start', async () => {
    updateSession({ people: [{ ...people[0], conditions: ['kivi_alerjisi'] }], catalog: [], conditionNames: { kivi_alerjisi: 'Kivi alerjisi' } });
    await render(<CardScreen id="1" onClose={jest.fn()} />);
    expect(screen.getByRole('header', { name: 'Kivi alerjisi' })).toBeTruthy();
  });

  it('says so when the guest it was opened for has left', async () => {
    await render(<CardScreen id="1" onClose={jest.fn()} />);
    await act(async () => updateSession({ people: [people[1]] }));
    expect(screen.getByText(t('person.missing'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('common.close') })).toBeTruthy();
  });

  it('keeps to the allowed words', () => {
    const lines = Object.entries(tr).filter(([key]) => key.startsWith('card.')).map(([, text]) => text);
    expect(lines.length).toBeGreaterThan(20);
    expect(lines.flatMap(findForbidden)).toEqual([]);
  });
});

describe('sending the list', () => {
  async function open(personId?: string) {
    await getPantry().add(product);
    await render(<ListScreen personId={personId} client={client()} onClose={jest.fn()} onPantry={jest.fn()} />);
  }

  it('asks whose list it is when there are several people', async () => {
    await open();
    expect(await screen.findByText(t('list.whose'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('list.send') })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Annem' }));
    expect(await screen.findByText('Annem için alışveriş')).toBeTruthy();
  });

  it('makes the picture on the phone and removes the file afterwards', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    await open('2');
    await fireEvent.press(await screen.findByRole('button', { name: t('list.send'), disabled: false }));
    // The receiver sees the file's name, so it says what it is and never whose.
    await waitFor(() => expect(share).toHaveBeenCalledWith({ url: expect.stringMatching(/^file:\/\/\/cache\/[\w-]+\/alisveris-listesi\.png$/) }));
    await waitFor(() => expect([...mockFiles]).toEqual([]));
    // The picture leaves the app, so it has to carry the notice itself.
    expect(screen.getByTestId('list-paper')).toHaveTextContent(/Kurallar ekip onayında/);
    // Recorded examples must not travel as advice either.
    expect(screen.getByTestId('list-paper')).toHaveTextContent(/Örnek sonuç: girdiğin etiket değerlendirilmedi/);
  });

  it('hides the name everywhere on the paper, and in the text sent when no picture can be made', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    jest.mocked(captureRef).mockRejectedValue(new Error('not in this build'));
    await open('2');
    await screen.findByText('Annem için alışveriş');
    await fireEvent.press(screen.getByRole('button', { name: t('list.hideName') }));
    expect(screen.getByTestId('list-paper')).not.toHaveTextContent(/Annem|Diyabet|Laktoz/);
    await fireEvent.press(await screen.findByRole('button', { name: t('list.send'), disabled: false }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    const [{ message }] = share.mock.calls[0] as [{ message: string }];
    expect(message).toMatch(/Yoğurt/);
    expect(message).not.toMatch(/Annem|Diyabet|Laktoz/);
  });

  it('two quick taps make one picture', async () => {
    let close!: () => void;
    const share = jest.spyOn(Share, 'share').mockImplementation(() => new Promise((done) => { close = () => done({ action: 'sharedAction' }); }));
    await open('2');
    const send = await screen.findByRole('button', { name: t('list.send'), disabled: false });
    await Promise.all([fireEvent.press(send), fireEvent.press(send)]);
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(captureRef).toHaveBeenCalledTimes(1);
    await act(async () => { close(); });
    await waitFor(() => expect(mockFiles.size).toBe(0));
  });

  it('leaves no picture behind when it cannot be named', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    mockMove.fails = true;
    await open('2');
    await fireEvent.press(await screen.findByRole('button', { name: t('list.send'), disabled: false }));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ message: expect.any(String) }));
    expect(mockFiles.size).toBe(0);
  });

  it('says for which condition a product needs another look, unless the name is hidden', async () => {
    await open('2');
    await screen.findByText('Annem için alışveriş');
    expect(screen.getByTestId('list-paper')).toHaveTextContent(/Diyabet: şekerler 48 g \/ 100 g/);
    await fireEvent.press(screen.getByRole('button', { name: t('list.hideName') }));
    expect(screen.getByTestId('list-paper')).toHaveTextContent(/şekerler 48 g \/ 100 g/);
    expect(screen.getByTestId('list-paper')).not.toHaveTextContent(/Diyabet/);
  });

  it('sends waiting products to the label-check group with the same status and date as the picture', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    jest.mocked(captureRef).mockRejectedValue(new Error('not in this build'));
    connectPantry(createPantry(memoryFiles().api, () => new Date(2026, 0, 3, 12).getTime()));
    await getPantry().add(product);
    await getPantry().add({ ...product, name: 'Pirinç' });
    const answers: (() => void)[] = [];
    const slow = client();
    const response = await slow.createAnalysis({ ingredients_text: 'Süt', conditions: people.flatMap(({ conditions }) => conditions) });
    slow.createAnalysis = () => new Promise((resolve) => { answers.push(() => resolve(response)); });
    await render(<ListScreen personId="2" client={slow} onClose={jest.fn()} onPantry={jest.fn()} />);
    expect(screen.getByText('2 ürün cevap bekliyor.')).toBeTruthy();
    const shown = 'Cevap alınamadı · Etikete 3 Ocak 2026 günü bakıldı';
    expect(screen.getAllByText(shown)).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: t('list.send'), disabled: false }));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ message: expect.stringContaining(
      `${t('list.check')}
- Pirinç · ${shown}
- Yoğurt · ${shown}`,
    ) }));
    await act(async () => { answers[0](); });
    expect(await screen.findByText('1 ürün cevap bekliyor.')).toBeTruthy();
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => { answers[1](); });
    expect(screen.queryByText('1 ürün cevap bekliyor.')).toBeNull();
  });

  it('opens the only person’s list without asking whose list it is', async () => {
    updateSession({ people: [people[0]] });
    await open();
    expect(screen.getByText('Elif için alışveriş')).toBeTruthy();
    expect(screen.queryByText(t('list.whose'))).toBeNull();
    expect(screen.queryByLabelText(t('list.whose'))).toBeNull();
  });

  it('never puts someone else\'s list in place of a guest who has left', async () => {
    await open('2');
    await screen.findByText('Annem için alışveriş');
    await act(async () => updateSession({ people: [people[0]] }));
    expect(screen.getByText(t('person.missing'))).toBeTruthy();
    expect(screen.queryByText('Elif için alışveriş')).toBeNull();
    expect(screen.queryByRole('button', { name: t('list.send') })).toBeNull();
  });

  it('says that kept products could not be opened, and tries again', async () => {
    const memory = memoryFiles();
    const first = createPantry(memory.api);
    await first.add(product);
    const stored = memory.files.get('pantry.json')!;
    memory.files.set('pantry.json', '{"version":2,"products":[]}');
    connectPantry(createPantry(memory.api));
    await render(<ListScreen personId="2" client={client()} onClose={jest.fn()} onPantry={jest.fn()} />);
    expect(await screen.findByText(t('pantry.loadError'))).toBeTruthy();
    memory.files.set('pantry.json', stored);
    await fireEvent.press(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByText('Annem için alışveriş')).toBeTruthy();
    expect(screen.queryByText(t('pantry.loadError'))).toBeNull();
  });

  it('says so when the shelf has nothing to buy', async () => {
    await render(<ListScreen personId="2" client={client()} onClose={jest.fn()} onPantry={jest.fn()} />);
    expect(await screen.findByText(t('list.empty'))).toBeTruthy();
  });
});
