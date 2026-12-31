import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { scanFromURLAsync } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { Share, StyleSheet } from 'react-native';
import qrcode from 'qrcode-generator';
import conditions from '../src/api/mock/conditions.json';
import type { AnalysisResponse } from '../src/api/types';
import { FamilyScreen } from '../src/features/family/FamilyScreen';
import { PersonScreen } from '../src/features/family/PersonScreen';
import { endOf, type GuestCode, readCode, untilText, writeCode } from '../src/features/guest/guestCode';
import { GuestScreen } from '../src/features/guest/GuestScreen';
import { hostMessage, replyText } from '../src/features/guest/hostText';
import { ReplyScreen } from '../src/features/guest/ReplyScreen';
import { VisitScreen } from '../src/features/guest/VisitScreen';
import { evaluator } from '../src/features/pantry/evaluations';
import { connectPantry, getPantry } from '../src/features/pantry/pantry';
import { createPantry } from '../src/features/pantry/pantryStore';
import { createMockClient } from '../src/api/mock';
import { t } from '../src/i18n';
import { findForbidden } from '../src/i18n/forbidden';
import tr from '../src/i18n/tr.json';
import { addGuest, addPerson, askedConditions, choosePerson, dropExpiredGuests, dropUnsupported, loadPeople, PersonError, removePerson, shareKeyOf, showPerson } from '../src/state/people';
import { secureProfileStorage } from '../src/state/profileStorage';
import { getSession, resetSession, updateSession } from '../src/state/session';
import { memoryFiles } from './memoryPantryFiles';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));
const mockCamera: { onBarcodeScanned?: (code: { data: string }) => void } = {};
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn(), jest.fn()],
  scanFromURLAsync: jest.fn(),
  CameraView: (props: { onBarcodeScanned: (code: { data: string }) => void }) => {
    mockCamera.onBarcodeScanned = props.onBarcodeScanned;
    return null;
  },
}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

// A Friday noon.
const now = new Date(2026, 11, 25, 12).getTime();
const known = conditions.conditions.map(({ condition_id }) => condition_id);
const deniz: GuestCode = { key: 'abcd1234', name: 'Deniz', conditions: ['colyak'], sharedAt: now, until: endOf('weekend', now) };
const values = new Map<string, string>();

beforeEach(() => {
  values.clear();
  jest.useFakeTimers({ now, doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'hrtime'] });
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => values.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { values.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => { values.delete(key); });
  resetSession();
  evaluator.forget();
  connectPantry(createPantry(memoryFiles().api));
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function host() {
  await choosePerson('Ayşe');
  await secureProfileStorage.save(['diyabet']);
  await loadPeople();
  updateSession({ catalog: conditions.conditions });
}
const names = () => getSession().people.map(({ name }) => name);

describe('the code', () => {
  it('carries a guest there and back, whatever is in the name', () => {
    for (const name of ['Deniz', 'Şükrü İ|ş,', '王', "A'b % c"]) {
      expect(readCode(writeCode({ ...deniz, name }), known, now)).toEqual({ kind: 'guest', guest: { ...deniz, name } });
    }
    // Small enough to be read from a phone screen in a hurry.
    const code = qrcode(0, 'M');
    code.addData(writeCode({ ...deniz, name: 'Şükrüoğluşükrüş', conditions: known }), 'Byte');
    code.make();
    expect(code.getModuleCount()).toBeLessThanOrEqual(69);
  });

  it('refuses what is not ours, broken, over, too long or newer', () => {
    const kind = (text: string, at = now) => readCode(text, known, at).kind;
    const text = writeCode(deniz);
    expect(['', 'https://example.com', 'NUTRISCAN', 'NUTRISCAN|x|y', `${text}|extra`, text.replace('Deniz', '%E0%A4%A'), text.replace('Deniz', ''), text.replace('colyak', 'ÇÖLYAK')].map((item) => kind(item)))
      .toEqual(Array(8).fill('other'));
    expect(kind(text, deniz.until)).toBe('expired');
    expect(kind(writeCode({ ...deniz, until: now + 40 * 86_400_000 }))).toBe('other');
    expect(kind(writeCode({ ...deniz, until: now + 14 * 86_400_000 }))).toBe('guest');
    expect(kind(writeCode({ ...deniz, until: now + 14.5 * 86_400_000 }))).toBe('other');
    expect(kind(writeCode({ ...deniz, sharedAt: now + 86_400_000 }))).toBe('other');
    expect(kind(writeCode({ ...deniz, sharedAt: deniz.until + 1000 }), now)).toBe('other');
    expect(kind(text.replace('NUTRISCAN|1', 'NUTRISCAN|2'))).toBe('newer');
    // A need this version has never heard of must not be left out quietly.
    expect(kind(writeCode({ ...deniz, conditions: ['colyak', 'kivi_alerjisi'] }))).toBe('newer');
  });

  it('ends with the day, the weekend or the week', () => {
    const end = (stay: Parameters<typeof endOf>[0], at = now) => untilText(endOf(stay, at), at);
    expect([end('today'), end('weekend'), end('week')]).toEqual(['Bugün 23.59', 'Pazar 23.59', '1 Ocak Cuma 23.59']);
    const sunday = new Date(2026, 11, 27, 20).getTime();
    expect(end('weekend', sunday)).toBe('Bugün 23.59');
  });
});

describe('a guest at the host\'s', () => {
  it('counts in every result until the visit is over, and then is gone from the phone', async () => {
    await host();
    await addGuest(deniz);
    expect(names()).toEqual(['Ayşe', 'Deniz']);
    expect(getSession().personName).toBe('Ayşe');
    expect(askedConditions(getSession())).toEqual(['diyabet', 'colyak']);
    await loadPeople();
    expect(getSession().people[1].guest).toEqual({ sharedAt: now, until: deniz.until });

    await dropExpiredGuests(deniz.until - 1);
    expect(names()).toEqual(['Ayşe', 'Deniz']);
    await dropExpiredGuests(deniz.until);
    expect(names()).toEqual(['Ayşe']);
    expect(askedConditions(getSession())).toEqual(['diyabet']);
    expect([...values.values()].join()).not.toMatch(/Deniz|colyak/);
  });

  it('a new code replaces the old one, an old one never replaces the new', async () => {
    await host();
    await addGuest(deniz);
    // Sent a few seconds after the first, because something was missing.
    const newer = readCode(writeCode({ ...deniz, conditions: ['colyak', 'sut_alerjisi'], sharedAt: now + 5000 }), [...known, 'sut_alerjisi'], now);
    await addGuest((newer as { guest: GuestCode }).guest);
    await addGuest((newer as { guest: GuestCode }).guest);
    expect(getSession().people).toHaveLength(2);
    await expect(addGuest(deniz)).rejects.toMatchObject({ reason: 'older' } satisfies Partial<PersonError>);
    expect(getSession().people[1].conditions).toEqual(['colyak', 'sut_alerjisi']);
  });

  it('does not add someone whose visit ended while the host was thinking', async () => {
    await host();
    await addGuest(deniz);
    const short = { ...deniz, sharedAt: now + 5000, until: now + 60_000 };
    jest.setSystemTime(now + 120_000);
    await expect(addGuest(short)).rejects.toMatchObject({ reason: 'expired' });
    expect(getSession().people[1].guest!.until).toBe(deniz.until);
  });

  it('leaves whole when the service stops answering for one of their needs', async () => {
    await host();
    await addGuest({ ...deniz, conditions: ['colyak', 'laktoz_intoleransi'] });
    const gone = await dropUnsupported(['diyabet', 'colyak']);
    expect(gone.map(({ person, conditions: ids }) => [person.name, ids])).toEqual([['Deniz', ['laktoz_intoleransi']]]);
    expect(names()).toEqual(['Ayşe']);
  });

  it('keeps a guest apart from someone at home with the same name', async () => {
    await host();
    await addPerson('Deniz');
    await addGuest(deniz);
    expect(names()).toEqual(['Ayşe', 'Deniz', 'Deniz (misafir)']);
  });

  it('a guest is never the only one left', async () => {
    await host();
    await addGuest(deniz);
    await expect(removePerson(getSession().people[0].id)).rejects.toMatchObject({ reason: 'last' });
    await removePerson(getSession().people[1].id);
    expect(names()).toEqual(['Ayşe']);
  });

  it('asks before adding, from the camera and from a picture', async () => {
    await host();
    const onAdded = jest.fn();
    await render(<GuestScreen onBack={jest.fn()} onAdded={onAdded} />);
    await act(async () => mockCamera.onBarcodeScanned!({ data: 'https://example.com' }));
    expect(screen.getByText(t('guest.other'))).toBeTruthy();
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///x.png', width: 1, height: 1 }] });
    jest.mocked(scanFromURLAsync).mockResolvedValueOnce([]).mockResolvedValueOnce([{ data: writeCode(deniz) } as never]);
    await fireEvent.press(screen.getByRole('button', { name: t('guest.fromPhoto') }));
    expect(await screen.findByText(t('guest.noCode'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('guest.fromPhoto') }));
    expect(await screen.findByRole('header', { name: t('guest.confirm', { name: 'Deniz' }) })).toBeTruthy();
    expect(screen.getByText('Çölyak')).toBeTruthy();
    expect(names()).toEqual(['Ayşe']);
    await fireEvent.press(screen.getByRole('button', { name: t('guest.yes') }));
    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    expect(names()).toEqual(['Ayşe', 'Deniz']);
  });

  it('shows how long, and cannot be edited by the host', async () => {
    await host();
    await addGuest(deniz);
    const props = { onPerson: jest.fn(), onAdd: jest.fn(), onGuest: jest.fn(), onSettings: jest.fn(), onSection: jest.fn(), onScan: jest.fn() };
    const family = await render(<FamilyScreen {...props} />);
    expect(screen.getByRole('button', { name: 'Deniz. Misafir · Pazar 23.59’a kadar. Çölyak' })).toBeTruthy();
    await family.unmount();
    await render(<PersonScreen id="guest-abcd1234" onBack={jest.fn()} onConditions={jest.fn()} onVisit={jest.fn()} onCard={jest.fn()} onList={jest.fn()} />);
    expect(screen.queryByLabelText(t('person.name'))).toBeNull();
    expect(screen.queryByRole('button', { name: t('visit.open') })).toBeNull();
    expect(screen.getByText(/25 Aralık günü paylaştı/)).toBeTruthy();
  });
});

describe('going to someone\'s home', () => {
  it('makes one code per person that a host\'s phone reads, and only once there is a name', async () => {
    await choosePerson(null);
    await secureProfileStorage.save(['colyak', 'sut_alerjisi']);
    await loadPeople();
    const { id } = getSession().people[0];
    await render(<VisitScreen id={id} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: t('visit.hasApp') }));
    expect(await screen.findByText(t('visit.nameFirst'))).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(t('visit.name')), ' Deniz ');
    await fireEvent.press(screen.getByRole('radio', { name: t('visit.weekend') }));
    expect(await screen.findByRole('image', { name: t('visit.codeLabel', { name: 'Deniz' }) })).toBeTruthy();
    expect(screen.getByText(/Deniz, Çölyak, .*Pazar 23.59/)).toBeTruthy();
    const key = await shareKeyOf(id);
    expect(await shareKeyOf(id)).toBe(key);
    await loadPeople();
    expect(getSession().people[0].shareKey).toBe(key);
  });

  it('says that the code could not be prepared, and tries again', async () => {
    await choosePerson('Deniz');
    await secureProfileStorage.save(['colyak']);
    await loadPeople();
    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('storage failure'));
    await render(<VisitScreen id={getSession().people[0].id} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: t('visit.hasApp') }));
    expect(await screen.findByText(t('visit.codeError'))).toBeTruthy();
    // The name is there already, so asking for it would lead nowhere.
    expect(screen.queryByText(t('visit.nameFirst'))).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByRole('image', { name: t('visit.codeLabel', { name: 'Deniz' }) })).toBeTruthy();
    expect(screen.queryByText(t('visit.codeError'))).toBeNull();
  });

  it('asks for the real name instead of what the family says, and on a Sunday leaves the weekend out', async () => {
    jest.setSystemTime(new Date(2026, 11, 27, 12));
    await choosePerson('Annem');
    await secureProfileStorage.save(['colyak']);
    await loadPeople();
    await render(<VisitScreen id={getSession().people[0].id} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: t('visit.hasApp') }));
    expect(screen.getByLabelText(t('visit.name')).props.value).toBe('');
    expect(screen.queryByRole('radio', { name: t('visit.weekend') })).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  it('writes the message for a host without the app, and sends it as the user left it', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    await choosePerson(null);
    await secureProfileStorage.save(['colyak']);
    await loadPeople();
    await render(<VisitScreen id={getSession().people[0].id} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: t('visit.noApp') }));
    const input = screen.getByLabelText(t('visit.messageTitle'));
    expect(input.props.value).toMatch(/^Şunları yiyemiyorum: gluten \(buğday.*fotoğrafını at/);
    await fireEvent.changeText(input, 'Teyzecim merhaba!');
    await fireEvent.press(screen.getByRole('button', { name: t('visit.sendMessage') }));
    expect(share).toHaveBeenCalledWith({ message: 'Teyzecim merhaba!' });
  });
});

describe('the texts', () => {
  it('has words for every condition and leaves none out', () => {
    const all = [...new Set(Object.keys(tr).flatMap((key) => /^card\.(\w+)\.tr$/.exec(key)?.[1] ?? []))];
    expect(all).toHaveLength(19);
    for (const id of all) expect(Object.keys(tr).filter((key) => key === `host.food.${id}` || key === `host.amount.${id}`)).toHaveLength(1);
    expect(hostMessage({ name: 'Annem', conditions: ['colyak', 'diyabet', 'kivi_alerjisi'] }))
      .toBe(`Annem şunları yiyemiyor: ${t('host.food.colyak')}. Annem şunlara da dikkat ediyor: şeker. Annem şunlara da dikkat ediyor: kivi_alerjisi. ${t('host.photo')} ${t('host.noAnswer')}`);
    expect(Object.entries(tr).filter(([key]) => /^(host|reply|guest|visit)\./.test(key)).flatMap(([, text]) => findForbidden(text))).toEqual([]);
  });

  const mention = (id: string, raw: string, kind = 'ingredient') => ({ id, raw, kind, match: { concept_id: id, concept_name_tr: raw, method: 'exact' } });
  const answer = (...results: [string, string, string[]][]) => ({
    mentions: [mention('m1', 'buğday unu'), mention('m2', 'süt', 'may_contain')],
    results: results.map(([condition_id, outcome, mention_ids]) => ({ condition_id, outcome, reasons: [{ rule_id: 'R', outcome, detail: '', mention_ids, source: {} }], unknown_mentions: [], coverage: { active_rules: 1, note_tr: '' } })),
  }) as unknown as AnalysisResponse;
  const reply = (analysis: AnalysisResponse, more: Partial<Parameters<typeof replyText>[0]> = {}) => replyText({ analysis, unread: false, instead: [], notice: null, ...more });

  it('answers with the worst result, and says yes only when nothing was found', () => {
    const wheat = answer(['laktoz_intoleransi', 'CAUTION', ['m2']], ['colyak', 'NOT_SUITABLE', ['m1']]);
    expect(reply(wheat, { instead: ['Mısır patlağı', 'Elma cipsi', 'Üçüncü'] })).toBe('Bunda buğday unu var, bu olmaz. Yerine Mısır patlağı ya da Elma cipsi olabilir, onun da arkasını bir çek.');
    expect(reply(answer(['sut_alerjisi', 'CAUTION', ['m2']]))).toBe('Etiketinde süt içerebilir yazıyor. Bunu almasan iyi olur.');
    const unsure = answer(['colyak', 'UNVERIFIED', []], ['diyabet', 'NO_ISSUE_FOUND', []]);
    expect(reply(unsure)).toBe(t('reply.unsure'));
    expect(reply(unsure, { unread: true, instead: ['Mısır patlağı'] })).toBe(t('reply.unread'));
    expect(reply(answer(['colyak', 'NO_ISSUE_FOUND', []]), { notice: 'Demo' })).toBe(`${t('reply.yes')} ${t('reply.kitchen')} (Demo)`);
  });

  describe('when the whole list was read and does not name it', () => {
    const open = (condition_id: string, more: object = {}) => ({
      condition_id, outcome: 'UNVERIFIED', unknown_mentions: [], coverage: { active_rules: 1, note_tr: '' },
      reasons: [{ rule_id: 'R', rule_type: 'default', outcome: 'UNVERIFIED', detail: '', mention_ids: [], source: {} }], ...more,
    });
    const glutenFree = { open_questions: [{ kind: 'claim', outcome: 'NO_ISSUE_FOUND', text: 'glutensiz' }] };
    const list = (...results: object[]) => ({
      mentions: [{ ...mention('m1', 'pirinç'), match: { concept_id: 'm1', method: 'exact', possible_sources: [] } }], results,
    }) as unknown as AnalysisResponse;

    it('says what was read and which words would settle it, instead of turning the product down', () => {
      const said = reply(list(open('colyak', glutenFree)), { instead: ['Mısır patlağı'] });
      expect(said).toBe('İçindekileri okudum, gluten yazmıyor. Yine de kesin yok diyemem. Paketin bir yerinde “glutensiz” yazıyor mu, bakar mısın? Yerine Mısır patlağı olabilir, onun da arkasını bir çek.');
    });

    it('is never friendlier than the result', () => {
      const milk = reply(list(open('sut_alerjisi'), open('colyak', glutenFree)));
      expect(milk).toMatch(/süt ve gluten yazmıyor\. Yine de kesin yok diyemem/);
      expect(milk).not.toMatch(/olur\b|alabilirsin|uygun|uymayan/);
      expect(reply(list(open('sut_alerjisi')))).toBe(`İçindekileri okudum, süt yazmıyor. Yine de kesin yok diyemem. ${t('open.absentLine')}`);
      // Only aspartame is looked for on the list, and the list says nothing about protein.
      expect(reply(list(open('fenilketonuri')))).toContain(t('open.absentLine.fenilketonuri'));
    });

    it('stays as it was while anything else is open', () => {
      const sugar = open('diyabet', { missing_inputs: ['sugars_g'] });
      expect(reply(list(open('colyak', glutenFree), sugar))).toBe(t('reply.unsure'));
      expect(reply(list(open('colyak', glutenFree)), { unread: true })).toBe(t('reply.unread'));
      const stronger = answer(['sut_alerjisi', 'CAUTION', ['m2']]);
      expect(reply({ ...stronger, results: [...stronger.results, open('colyak', glutenFree)] } as never)).toBe('Etiketinde süt içerebilir yazıyor. Bunu almasan iyi olur.');
    });
  });

  it('never approves the food, and quotes only words that were read as printed', () => {
    const yes = reply(answer(['colyak', 'NO_ISSUE_FOUND', []]));
    expect(yes).not.toMatch(/olur\b(?!sa)|alabilirsin|uygun/);
    const guessed = answer(['colyak', 'NOT_SUITABLE', ['m1']]);
    guessed.mentions[0].match.method = 'fuzzy';
    expect(reply(guessed)).toBe(t('reply.noPlain'));
    // Lactose-free milk is no help with a milk allergy, so the message must not offer it.
    expect(hostMessage({ name: null, conditions: ['sut_alerjisi', 'laktoz_intoleransi'] })).not.toMatch(/laktozsuzu olur/);
  });

  it('stops when the guest it was written for leaves meanwhile', async () => {
    await host();
    await addGuest(deniz);
    showPerson(getSession().people[1]);
    updateSession({ analysis: answer(['colyak', 'NOT_SUITABLE', ['m1']], ['diyabet', 'NO_ISSUE_FOUND', []]) });
    await render(<ReplyScreen client={createMockClient({ delayMs: 0, mode: 'reviewed' })} onBack={jest.fn()} />);
    expect(screen.getByLabelText(t('reply.title')).props.value).toMatch(/buğday unu var/);
    await act(async () => { await dropExpiredGuests(deniz.until); });
    expect(screen.queryByLabelText(t('reply.title'))).toBeNull();
    // Without a colour of its own the text is black, on a dark page too.
    expect(StyleSheet.flatten(screen.getByText(t('reply.gone')).props.style).color).toBeTruthy();
  });

  it('offers something from the user\'s own shelf that nothing was found in, never an unsuitable one', async () => {
    await choosePerson(null);
    await secureProfileStorage.save(['colyak']);
    await loadPeople();
    const base = { shelf: 'buy' as const, basis: 'per_100g' as const, nutrition: {}, complete: true };
    await getPantry().add({ ...base, name: 'Buğdaylı', ingredientsText: 'buğday unu' });
    await getPantry().add({ ...base, name: 'Pirinçli', ingredientsText: 'pirinç' });
    const client = createMockClient({ delayMs: 0, mode: 'reviewed' });
    client.createAnalysis = async ({ ingredients_text }) => (ingredients_text === 'pirinç' ? answer(['colyak', 'NO_ISSUE_FOUND', []]) : answer(['colyak', 'NOT_SUITABLE', ['m1']]));
    updateSession({ analysis: answer(['colyak', 'NOT_SUITABLE', ['m1']]) });
    await render(<ReplyScreen client={client} onBack={jest.fn()} />);
    await waitFor(() => expect(screen.getByLabelText(t('reply.title')).props.value).toMatch(/Yerine Pirinçli olabilir/));
    expect(screen.getByLabelText(t('reply.title')).props.value).not.toMatch(/Buğdaylı/);
  });
});
