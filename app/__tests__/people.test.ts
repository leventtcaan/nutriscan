import * as SecureStore from 'expo-secure-store';
import { createMockClient } from '../src/api/mock';
import { askedConditions, PERSON_COLORS } from '../src/state/people';
import { activatePerson, addPerson, dropUnsupported, choosePerson, editPerson, loadPeople, removePerson } from '../src/state/people';
import { PEOPLE_KEY, personStorage, PROFILE_KEY, secureProfileStorage } from '../src/state/profileStorage';
import { getSession, resetSession, setConditions, updateSession } from '../src/state/session';
import { buildAnalysisRequest } from '../src/features/review/reviewModel';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));

const values = new Map<string, string>();
beforeEach(() => {
  values.clear();
  resetSession();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => values.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { values.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => { values.delete(key); });
});
const names = () => getSession().people.map(({ name }) => name);

describe('from one person to a family', () => {
  it('opens a record written before colours existed without losing anything', async () => {
    values.set(PEOPLE_KEY, JSON.stringify({ activeId: '7', people: [{ id: '7', name: 'Elif', conditions: ['colyak', 'diyabet'] }] }));
    await loadPeople();
    expect(getSession()).toMatchObject({ personId: '7', personName: 'Elif', selected: ['colyak', 'diyabet'] });
    expect(getSession().people).toEqual([{ id: '7', name: 'Elif', color: PERSON_COLORS[0], conditions: ['colyak', 'diyabet'] }]);
    await addPerson('Annem');
    await loadPeople();
    expect(getSession().people[0]).toMatchObject({ id: '7', name: 'Elif', conditions: ['colyak', 'diyabet'] });
  });

  it('opens the very first record too, a bare list of conditions', async () => {
    values.set(PROFILE_KEY, '["laktoz_intoleransi"]');
    await loadPeople();
    await addPerson('Annem');
    expect(getSession().people.map(({ name, conditions }) => [name, conditions])).toEqual([[null, ['laktoz_intoleransi']], ['Annem', []]]);
    expect(values.has(PROFILE_KEY)).toBe(false);
  });

  it('keeps each person\'s conditions apart and gives each a colour', async () => {
    await choosePerson('Elif');
    await secureProfileStorage.save(['colyak']);
    await loadPeople();
    await addPerson('Annem');
    expect(getSession()).toMatchObject({ personName: 'Annem', selected: [] });
    updateSession({ selected: ['diyabet'] });
    await secureProfileStorage.save(['diyabet']);
    await activatePerson(getSession().people[0].id);
    expect(getSession()).toMatchObject({ personName: 'Elif', selected: ['colyak'] });
    await loadPeople();
    expect(getSession().people.map(({ conditions }) => conditions)).toEqual([['colyak'], ['diyabet']]);
    expect(new Set(getSession().people.map(({ color }) => color)).size).toBe(2);
  });

  it('refuses the same name twice, renames, recolours and removes', async () => {
    await choosePerson('Elif');
    await expect(addPerson('elif')).rejects.toThrow('duplicate');
    await addPerson('Annem');
    const [elif, annem] = getSession().people;
    await expect(editPerson(annem.id, { name: 'Elif' })).rejects.toThrow('duplicate');
    await editPerson(annem.id, { name: 'Anneannem', color: PERSON_COLORS[3] });
    expect(getSession().people[1]).toMatchObject({ name: 'Anneannem', color: PERSON_COLORS[3] });
    await removePerson(annem.id);
    expect(names()).toEqual(['Elif']);
    expect(getSession().personId).toBe(elif.id);
    await expect(removePerson(elif.id)).rejects.toThrow('last');
  });

  it('keeps every person when several changes come at once', async () => {
    await choosePerson('Elif');
    await Promise.all([addPerson('Annem'), addPerson('Babam'), addPerson('Çocuğum')]);
    await loadPeople();
    expect(names()).toEqual(['Elif', 'Annem', 'Babam', 'Çocuğum']);
    expect(new Set(getSession().people.map(({ id }) => id)).size).toBe(4);
  });

  it('skips a damaged person, not the family', async () => {
    values.set(PEOPLE_KEY, JSON.stringify({ activeId: 'x', people: [{ id: '1', name: 'Elif', conditions: ['colyak'] }, { id: 'x', name: 4 }, null] }));
    await loadPeople();
    expect(names()).toEqual(['Elif']);
    expect(getSession().personId).toBe('1');
  });
});

describe('editing one person', () => {
  it('writes to that person even when another one becomes active meanwhile', async () => {
    await choosePerson('Elif');
    await secureProfileStorage.save(['colyak']);
    await loadPeople();
    await addPerson('Annem');
    const [elif, annem] = getSession().people;
    await activatePerson(elif.id);
    setConditions(annem.id, ['diyabet']);
    await personStorage(annem.id).save(['diyabet']);
    expect(getSession()).toMatchObject({ personName: 'Elif', selected: ['colyak'] });
    expect(getSession().people.map(({ conditions }) => conditions)).toEqual([['colyak'], ['diyabet']]);
    expect(await personStorage(annem.id).load()).toEqual(['diyabet']);
    expect(await personStorage(elif.id).load()).toEqual(['colyak']);
    await expect(personStorage('gone').save(['colyak'])).rejects.toThrow();
  });

  it('removes a retired condition from everyone and says from whom', async () => {
    await choosePerson('Elif');
    await secureProfileStorage.save(['colyak', 'eski']);
    await loadPeople();
    await addPerson('Annem');
    await secureProfileStorage.save(['eski', 'diyabet']);
    await loadPeople();
    const removed = await dropUnsupported(['colyak', 'diyabet']);
    expect(removed.map(({ person, conditions }) => [person.name, conditions])).toEqual([['Elif', ['eski']], ['Annem', ['eski']]]);
    expect(getSession().people.map(({ conditions }) => conditions)).toEqual([['colyak'], ['diyabet']]);
    expect(await dropUnsupported(['colyak', 'diyabet'])).toEqual([]);
  });
});

describe('one request for everyone', () => {
  it('asks each condition once, in order', () => {
    updateSession({
      people: [
        { id: '1', name: 'Elif', color: '#fff', conditions: ['colyak', 'diyabet'] },
        { id: '2', name: 'Annem', color: '#fff', conditions: ['diyabet', 'hipertansiyon'] },
      ],
      personId: '1', selected: ['colyak', 'diyabet'],
    });
    expect(askedConditions(getSession())).toEqual(['colyak', 'diyabet', 'hipertansiyon']);
  });

  it('never carries a name, a colour or how many people there are', () => {
    updateSession({
      people: [{ id: '91', name: 'Gülizar', color: '#ABCDEF', conditions: ['colyak'] }, { id: '92', name: 'Teoman', color: '#FEDCBA', conditions: ['colyak'] }],
      personId: '91', personName: 'Gülizar', selected: ['colyak'],
    });
    const body = buildAnalysisRequest({ ingredientsText: 'Süt', basis: 'per_100g', nutrition: {} }, askedConditions(getSession()));
    expect(body).toEqual({ ingredients_text: 'Süt', conditions: ['colyak'] });
    expect(JSON.stringify(body)).not.toMatch(/Gülizar|Teoman|ABCDEF|FEDCBA|9[12]/);
    expect(createMockClient().listConditions.length).toBe(0);
  });
});
