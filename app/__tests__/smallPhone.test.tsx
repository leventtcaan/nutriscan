import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView, Text, View } from 'react-native';
import type { ApiClient } from '../src/api/client';
import { ApiError } from '../src/api/errors';
import { createMockClient } from '../src/api/mock';
import fixture from '../src/api/mock/conditions.json';
import { Text as ScaledText } from '../src/components/Text';
import { VisitScreen } from '../src/features/guest/VisitScreen';
import { FamilyScreen } from '../src/features/family/FamilyScreen';
import { PersonScreen } from '../src/features/family/PersonScreen';
import { NotebookScreen } from '../src/features/notebook/NotebookScreen';
import { WordScreen } from '../src/features/notebook/WordScreen';
import { evaluator } from '../src/features/pantry/evaluations';
import { connectPantry, getPantry } from '../src/features/pantry/pantry';
import { CompareScreen } from '../src/features/compare/CompareScreen';
import { HomeScreen } from '../src/features/home/HomeScreen';
import { MeScreen } from '../src/features/me/MeScreen';
import { HistoryScreen } from '../src/features/history/HistoryScreen';
import { createPantry } from '../src/features/pantry/pantryStore';
import { ProductScreen } from '../src/features/pantry/ProductScreen';
import { SaveScreen } from '../src/features/pantry/SaveScreen';
import { ProfileScreen } from '../src/features/profile/ProfileScreen';
import { WhoScreen } from '../src/features/profile/WhoScreen';
import { connectScan, createMemoryScan } from '../src/features/results/photo';
import { ResultsScreen } from '../src/features/results/ResultsScreen';
import { TextScreen } from '../src/features/review/TextScreen';
import { ValueScreen } from '../src/features/review/ValueScreen';
import { OutcomeGuideScreen, SourcesScreen } from '../src/features/settings/GuideScreens';
import { AboutScreen, PrivacyScreen, SettingsScreen } from '../src/features/settings/SettingsScreen';
import { WelcomeScreen } from '../src/features/settings/WelcomeScreen';
import { CardScreen } from '../src/features/share/CardScreen';
import { ListScreen } from '../src/features/share/ListScreen';
import { WhyScreen } from '../src/features/why/WhyScreen';
import { createMemoryProfileStorage } from '../src/state/profileStorage';
import { resetSession, startFromLabel, submitText, updateSession } from '../src/state/session';
import { findOverflow, SMALL_PHONE } from './layoutAudit';
import { memoryFiles } from './memoryPantryFiles';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true, default: () => ({ width: 375, height: 667, scale: 2, fontScale: 3.1 }),
}));
// The audit is about sizes; without motion it does not depend on an animation driver that only a phone has.
jest.mock('../src/theme', () => ({ ...jest.requireActual('../src/theme'), useReducedMotion: () => true }));
jest.mock('../src/state/localPreferences', () => ({ useLocalPreferences: () => ({ status: 'accepted', accept: jest.fn(), erase: jest.fn(), retry: jest.fn() }) }));

const allergies = ['yumurta:Yumurta', 'yer_fistigi:Yer fıstığı', 'soya:Soya', 'sut:Süt', 'sert_kabuklu:Sert kabuklu meyve', 'balik:Balık',
  'kabuklu:Kabuklu deniz ürünü', 'yumusakca:Yumuşakça', 'susam:Susam', 'hardal:Hardal', 'kereviz:Kereviz', 'aci_bakla:Acı bakla'].map((entry) => {
  const [id, name] = entry.split(':');
  return { ...fixture.conditions[0], condition_id: `${id}_alerjisi`, name_tr: `${name} alerjisi`, active_rules: 1 };
});
const catalog = [...fixture.conditions, ...allergies];
const people = [
  { id: '1', name: 'Anneannem', shareKey: 'abcd1234', color: '#FFD84A', conditions: fixture.conditions.map(({ condition_id }) => condition_id) },
  { id: '2', name: 'Çocuğum', color: '#F2A58E', conditions: allergies.map(({ condition_id }) => condition_id) },
];
const client = (): ApiClient => ({ ...createMockClient({ delayMs: 0, mode: 'reviewed' }), testRules: true, listConditions: async () => ({ versions: {}, conditions: catalog }) as never });
const no = () => {};
const settle = () => act(async () => { for (let i = 0; i < 60; i += 1) await Promise.resolve(); await new Promise((done) => { setTimeout(done, 20); }); });
let id = '';

beforeEach(async () => {
  resetSession();
  evaluator.forget();
  connectScan(createMemoryScan());
  connectPantry(createPantry(memoryFiles().api, () => Date.now() - 100 * 86_400_000));
  const product = { name: 'Fındıklı karabuğdaylı kahvaltılık gevrek', basis: 'per_100g', nutrition: { sugars_g: '48' }, complete: false, ingredientsText: 'Buğday unu, şeker' } as const;
  id = (await getPantry().add({ ...product, shelf: 'buy' })).id;
  await getPantry().add({ ...product, shelf: 'avoid' });
  updateSession({ people, personId: '1', personName: 'Anneannem', selected: people[0].conditions, catalog });
});

async function audit(element: React.ReactElement, before?: () => Promise<void>) {
  await render(element);
  await settle();
  await before?.();
  expect(findOverflow(screen.toJSON() as never, SMALL_PHONE)).toEqual([]);
}

describe('the auditor itself', () => {
  it('finds a word that is too wide, a row that cannot shrink and cut text', async () => {
    await render(
      <View style={{ paddingHorizontal: 20 }}>
        <Text style={{ fontSize: 60 }}>Doğrulanamadı</Text>
        <View style={{ flexDirection: 'row' }}><Text style={{ fontSize: 17 }}>Bir iki üç dört beş altı</Text></View>
        <Text numberOfLines={1} style={{ fontSize: 10 }}>kısa</Text>
        <View style={{ height: 20 }}><Text style={{ fontSize: 17 }}>a</Text></View>
      </View>,
    );
    expect(findOverflow(screen.toJSON() as never, SMALL_PHONE)).toHaveLength(4);
  });

  it('counts the padding inside a scroll view', async () => {
    await render(<ScrollView contentContainerStyle={{ paddingHorizontal: 100 }}><Text style={{ fontSize: 30, maxWidth: 400 }} maxFontSizeMultiplier={1}>Doğrulanamadı</Text></ScrollView>);
    expect(findOverflow(screen.toJSON() as never, SMALL_PHONE)).toHaveLength(1);
  });

  it('is content with text that wraps', async () => {
    await render(<View style={{ flexDirection: 'row' }}><Text style={{ fontSize: 17, flex: 1 }}>Bir iki üç dört beş altı</Text></View>);
    expect(findOverflow(screen.toJSON() as never, SMALL_PHONE)).toEqual([]);
  });
});

it('short headings still grow with the phone\'s setting', async () => {
  await render(<ScaledText style={{ fontSize: 38 }} maxFontSizeMultiplier={1.7}>Dolap</ScaledText>);
  expect(screen.getByText('Dolap').props.maxFontSizeMultiplier).toBeCloseTo(1.7);
  await render(<ScaledText style={{ fontSize: 38 }} maxFontSizeMultiplier={1.7}>Fenilketonüri</ScaledText>);
  const grown = screen.getByText('Fenilketonüri').props.maxFontSizeMultiplier;
  expect(grown).toBeGreaterThan(1.1);
  expect(grown).toBeLessThan(1.4);
});

describe('every screen on an iPhone SE at the largest text size', () => {
  it('Karşılama', () => audit(<WelcomeScreen />));
  it('Kimin için', () => audit(<WhoScreen onDone={no} />));
  it('Neye dikkat ediyor, alerjiler açık', () => audit(
    <ProfileScreen client={client()} storage={createMemoryProfileStorage(people[0].conditions)} onContinue={no} />,
    async () => { await fireEvent.press(screen.getByRole('button', { name: 'Gıda alerjisi' })); },
  ));
  it('Dolap', () => audit(<HistoryScreen client={client()} onScan={no} onType={no} onOpen={no} onOpenTrip={no} onSection={no} onSend={no} onCompare={no} />));
  it('Dolap, boş', async () => {
    connectPantry(createPantry(memoryFiles().api));
    await audit(<HistoryScreen client={client()} onScan={no} onType={no} onOpen={no} onOpenTrip={no} onSection={no} onSend={no} onCompare={no} />);
  });
  it('Ana sayfa', () => audit(<HomeScreen client={client()} onScan={no} onType={no} onOpen={no} onOpenTrip={no} onSection={no} onHistory={no} />));
  it('Ana sayfa, ilk gün', async () => {
    connectPantry(createPantry(memoryFiles().api));
    await audit(<HomeScreen client={client()} onScan={no} onType={no} onOpen={no} onOpenTrip={no} onSection={no} onHistory={no} />);
  });
  it('Profil', () => audit(<MeScreen client={client()} onSection={no} onScan={no} onPerson={no} onHistory={no} onWords={no} onSettings={no} onOutcomes={no} />));
  it('Karşılaştırma', () => {
    const [first, second] = getPantry().get().products;
    return audit(<CompareScreen client={client()} first={first.id} second={second.id} onOpen={no} onBack={no} />);
  });
  it('Ürün', () => audit(<ProductScreen id={id} client={client()} onBack={no} onResult={no} onLookAgain={no} />));
  it('Hangi rafa', () => audit(<SaveScreen onSaved={no} onCancel={no} />));
  it('Aile', () => audit(<FamilyScreen client={client()} onPerson={no} onAdd={no} onGuest={no} onSection={no} onScan={no} />));
  it('Kişi', () => audit(<PersonScreen id="2" onBack={no} onConditions={no} onVisit={no} onCard={no} onList={no} />));
  it('Misafirliğe gidiyorum', () => audit(<VisitScreen id="1" onBack={no} />));
  it('Misafir kodu', () => audit(<VisitScreen id="1" onBack={no} />, async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Var' }));
    await screen.findByRole('image');
  }));
  it('Hazır mesaj', () => audit(<VisitScreen id="1" onBack={no} />, async () => { await fireEvent.press(screen.getByRole('button', { name: 'Yok' })); }));
  it.each([true, false])('Sonuç, fotoğraf %p', async (photo) => {
    if (photo) {
      const source = createMemoryScan();
      connectScan(source);
      const label = { photo: { uri: 'file:///a.jpg', width: 10, height: 20 }, lines: [], ingredientsText: 'Buğday unu', nutrition: { salt_g: '0,3' }, basis: 'per_100g', complete: false } as const;
      source.setScan({ kind: 'label', label: label as never });
      startFromLabel(label as never);
    } else {
      submitText('Buğday unu, şeker');
    }
    await audit(<ResultsScreen client={client()} onNavigate={no} />);
  });
  it('Sonuç, bağlantı yok', async () => {
    submitText('Buğday unu');
    await audit(<ResultsScreen client={{ ...client(), createAnalysis: async () => { throw new ApiError('network', 'x'); } }} onNavigate={no} />);
  });
  it.each(['colyak', 'diyabet', 'hipertansiyon', 'laktoz_intoleransi', 'fenilketonuri'])('Neden, %s', async (condition) => {
    submitText('Buğday unu');
    updateSession({ analysis: await client().createAnalysis({ ingredients_text: 'x', conditions: people[0].conditions }) });
    await audit(<WhyScreen conditionId={condition} client={client()} onBack={no} onSelect={no} onEditNutrient={no} />);
  });
  it('Metin', () => audit(<TextScreen onSubmit={no} onBack={no} />));
  it('Eksik sayı', () => audit(<ValueScreen field="carbohydrate_g" onDone={no} onBack={no} />));
  it('Defter', () => audit(<NotebookScreen client={client()} onWord={no} onBack={no} onScan={no} />));
  it('Kelime', () => audit(<WordScreen conditionId="colyak" word="en:wheat-flour" client={client()} onBack={no} onProduct={no} />));
  it.each(['1', '2'])('Kart, %s', (person) => audit(<CardScreen id={person} onClose={no} />));
  it('lets a single-condition card sentence grow and keeps it inside the scroll area', async () => {
    updateSession({ people: [{ ...people[0], conditions: ['colyak'] }] });
    await audit(<CardScreen id="1" onClose={no} />);
    const sentence = screen.getByRole('header', { name: 'Çölyak hastalığım var.' });
    expect(sentence.props.maxFontSizeMultiplier).toBeGreaterThan(1.4);
    expect(sentence.props.numberOfLines).toBeUndefined();
    expect(screen.UNSAFE_getByType(ScrollView).findByProps({ accessibilityRole: 'header' })).toBeTruthy();
  });
  it('Liste', () => audit(
    <ListScreen personId="1" client={client()} onClose={no} onPantry={no} />,
    async () => { await screen.findByTestId('list-paper'); },
  ));
  it('Ayarlar', () => audit(<SettingsScreen onBack={no} onGuide={no} onSources={no} onPrivacy={no} onTour={no} onAbout={no} />));
  it('Sonuçlar ne demek', () => audit(<OutcomeGuideScreen onBack={no} />));
  it('Kaynaklar', () => audit(<SourcesScreen onBack={no} />));
  it('Verilerim', () => audit(<PrivacyScreen onBack={no} />));
  it('Hakkında', () => audit(<AboutScreen onBack={no} />));
});
