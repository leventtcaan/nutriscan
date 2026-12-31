import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { AccessibilityInfo, AppState, Linking } from 'react-native';
import { changeSettings, DEFAULTS, getSettings } from '../src/state/settings';
import { answers, byBarcode, byFront, glance, sureOnFront, type Recognised } from '../src/features/products/identify';
import { withList } from '../src/features/products/findList';
import { readUnknown } from '../src/features/products/readUnknown';
import * as LabelOcr from '../modules/label-ocr';
import { CameraScreen } from '../src/features/scan/CameraScreen';
import { barcodeOn } from '../src/features/scan/barcode';
import { scanFront, scanLabel, scanTable } from '../src/features/scan/scanLabel';
import { clearScan, getScan, setScan } from '../src/features/scan/scanStore';
import { strings } from '../src/features/scan/strings';
import { noteReach } from '../src/api/reach';
import type { ApiClient } from '../src/api/client';
import type { ScanResult } from '../src/features/scan/types';
import { findForbidden } from '../src/i18n/forbidden';

const mockPermission = { granted: true, canAskAgain: true };
const mockRequest = jest.fn();
const mockRefresh = jest.fn();
const mockTakePicture = jest.fn();
let mockBarcode: (data: string) => void = () => {};

jest.mock('expo-camera', () => {
  const { useImperativeHandle, useEffect } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    useCameraPermissions: () => [mockPermission, mockRequest, mockRefresh],
    CameraView: ({ ref, onCameraReady, enableTorch, onBarcodeScanned }: { ref: unknown; onCameraReady: () => void; enableTorch: boolean; onBarcodeScanned: (seen: { data: string }) => void }) => {
      mockBarcode = (data) => onBarcodeScanned({ data });
      useImperativeHandle(ref, () => ({ takePictureAsync: mockTakePicture }));
      useEffect(() => onCameraReady(), []);
      return <View testID="camera" accessibilityValue={{ text: String(enableTorch) }} />;
    },
  };
});
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('../modules/label-ocr', () => ({ __esModule: true, canReadLabels: true, cancelReading: jest.fn(), forgetPhoto: jest.fn(), readLabel: jest.fn() }));
jest.mock('../src/features/scan/barcode', () => ({ BARCODES: ['ean13'], barcodeOn: jest.fn() }));
jest.mock('../src/features/products/identify', () => ({ answers: jest.fn(), byBarcode: jest.fn(), byFront: jest.fn(), glance: jest.fn(), sureOnFront: jest.fn(), saysBrand: () => false }));
jest.mock('../src/features/products/readUnknown', () => ({ readUnknown: jest.fn(), byLanguageModel: () => true }));
jest.mock('../src/features/products/findList', () => ({ withList: jest.fn(), lacksList: ({ name, found }: { name: string | null; found: unknown }) => Boolean(name) && found === null }));
jest.mock('../src/features/scan/scanLabel', () => ({ FRONT_LETTERS: 300, scanFront: jest.fn(), scanLabel: jest.fn(), scanTable: jest.fn() }));


const scan = jest.mocked(scanLabel);
const pick = jest.mocked(ImagePicker.launchImageLibraryAsync);
const label: ScanResult = {
  kind: 'label',
  label: {
    photo: { uri: 'file:///a.jpg', width: 1, height: 1 }, lines: [], ingredientsText: 'İçindekiler: Şeker', nutrition: {},
    basis: 'per_100g', complete: true,
  },
};

const handlers = { onScanned: jest.fn(), onWrite: jest.fn(), onClose: jest.fn() };
const show = () => render(<CameraScreen {...handlers} />);
const press = (name: string) => act(async () => { fireEvent.press(screen.getByLabelText(name)); });
const pressText = (name: string) => act(async () => { fireEvent.press(screen.getByText(name)); });

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(LabelOcr, 'canReadLabels', true);
  Object.assign(mockPermission, { granted: true, canAskAgain: true });
  mockTakePicture.mockResolvedValue({ uri: 'file:///a.jpg' });
  scan.mockResolvedValue(label);
  jest.mocked(barcodeOn).mockResolvedValue(null);
  jest.mocked(byBarcode).mockResolvedValue(null);
  jest.mocked(byFront).mockResolvedValue([]);
  jest.mocked(glance).mockResolvedValue(null);
  jest.mocked(sureOnFront).mockReturnValue(undefined);
  jest.mocked(readUnknown).mockResolvedValue([]);
  jest.mocked(withList).mockResolvedValue(null);
  changeSettings(DEFAULTS);
  jest.mocked(scanFront).mockResolvedValue(null);
  jest.mocked(answers).mockResolvedValue(false);
});

describe('CameraScreen', () => {
  it('reads the photo taken with the button and hands over the label', async () => {
    show();
    await press(strings.capture);
    expect(scan).toHaveBeenCalledWith('file:///a.jpg');
    expect(handlers.onScanned).toHaveBeenCalledWith(label);
  });

  it('reads a photo from the library', async () => {
    pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///b.jpg', width: 1, height: 1 }] });
    show();
    await press(strings.gallery);
    expect(scan).toHaveBeenCalledWith('file:///b.jpg');
    expect(handlers.onScanned).toHaveBeenCalledTimes(1);
  });

  it('looks for one number in the table, lets go of the photo, and asks again when it is not there', async () => {
    const onRead = jest.fn();
    render(<CameraScreen {...handlers} table={{ field: 'salt_g', onRead }} />);
    jest.mocked(scanTable).mockResolvedValueOnce(null).mockResolvedValueOnce({ value: '1,2', basis: 'per_100g' });
    await press(strings.capture);
    expect(screen.getByText(strings.noValueTitle)).toBeTruthy();
    await pressText(strings.again);
    await press(strings.capture);
    expect(scanTable).toHaveBeenLastCalledWith('file:///a.jpg', 'salt_g');
    expect(onRead).toHaveBeenCalledWith({ value: '1,2', basis: 'per_100g' });
    expect(LabelOcr.forgetPhoto).toHaveBeenCalledWith('file:///a.jpg');
    expect(handlers.onScanned).not.toHaveBeenCalled();
  });

  describe('a barcode on a chosen photo', () => {
    const lor = { barcode: '8698666741195', name: 'Lor Peyniri', brand: null, found: { in: 'record', record: {} } } as never;
    async function choosePhoto(onRecognised = jest.fn()) {
      pick.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///a.jpg', width: 1, height: 1 }] } as never);
      jest.mocked(barcodeOn).mockResolvedValue('8698666741195');
      await render(<CameraScreen {...handlers} onRecognised={onRecognised} />);
      await press(strings.gallery);
      return onRecognised;
    }

    it('opens the product when the photo shows no ingredients', async () => {
      scan.mockResolvedValueOnce({ kind: 'unreadable' });
      jest.mocked(byBarcode).mockResolvedValue(lor);
      const onRecognised = await choosePhoto();
      await waitFor(() => expect(onRecognised).toHaveBeenCalledWith(lor));
    });

    it('says that nobody recorded it, not that the photo is blurred', async () => {
      changeSettings({ readUnknown: 'no' });
      scan.mockResolvedValueOnce({ kind: 'unreadable' });
      const onRecognised = await choosePhoto();
      expect(await screen.findByText(strings.notListedTitle)).toBeTruthy();
      expect(screen.queryByText(strings.blurryTitle)).toBeNull();
      expect(onRecognised).not.toHaveBeenCalled();
    });

    it('gives a label that was read its name, and the label decides', async () => {
      scan.mockResolvedValueOnce(label);
      jest.mocked(byBarcode).mockResolvedValue(lor);
      const onRecognised = await choosePhoto();
      await waitFor(() => expect(handlers.onScanned).toHaveBeenCalledWith({
        ...label, label: { ...(label as { label: object }).label, pack: { barcode: '8698666741195', name: 'Lor Peyniri' } },
      }));
      expect(onRecognised).not.toHaveBeenCalled();
    });

    it.each(['8698666741195', null])('uses only the gallery photo barcode (%p)', async (code) => {
      changeSettings({ autoRead: false });
      pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///a.jpg', width: 1, height: 1 }] });
      jest.mocked(barcodeOn).mockResolvedValue(code);
      await render(<CameraScreen {...handlers} onRecognised={jest.fn()} />);
      await act(async () => mockBarcode('8690000000017'));
      await press(strings.gallery);
      const result = handlers.onScanned.mock.lastCall![0];
      expect(result.label.pack?.barcode).toBe(code ?? undefined);
    });

    it('leaves a second photo from the gallery to the pack it was asked for, not to the one in view', async () => {
      changeSettings({ autoRead: false });
      const pack = { barcode: '8690000000017', name: 'Gofret' };
      pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///a.jpg', width: 1, height: 1 }] });
      await render(<CameraScreen {...handlers} last={{ again: true, barcode: pack.barcode, pack }} />);
      await act(async () => mockBarcode('8690000000024'));
      await press(strings.gallery);
      // Without a pack of its own the session keeps the open one (session.startFromLabel).
      expect(handlers.onScanned.mock.lastCall![0].label.pack).toBeUndefined();
    });

    it.each([false, true])('drops a live answer invalidated by the picker (picker already closed: %p)', async (closed) => {
      changeSettings({ autoRead: false });
      let reply!: (value: Recognised) => void;
      let closePicker!: (value: ImagePicker.ImagePickerResult) => void;
      const live = { barcode: '8690000000017', name: 'Gofret', brand: null, found: { in: 'record' as const, record: {} as never } };
      jest.mocked(byBarcode).mockReturnValueOnce(new Promise((done) => { reply = done; }));
      jest.mocked(answers).mockResolvedValue(true);
      pick.mockReturnValueOnce(new Promise((done) => { closePicker = done; }));
      const onRecognised = jest.fn();
      await render(<CameraScreen {...handlers} onRecognised={onRecognised} />);
      await act(async () => mockBarcode(live.barcode));
      await press(strings.gallery);
      const close = () => act(async () => closePicker({ canceled: true, assets: null }));
      if (closed) await close();
      await act(async () => reply(live));
      if (!closed) await close();
      expect(onRecognised).not.toHaveBeenCalled();
    });
  });

  it('stays on the camera when the library is closed without a choice', async () => {
    pick.mockResolvedValue({ canceled: true, assets: null });
    show();
    await press(strings.gallery);
    expect(scan).not.toHaveBeenCalled();
    expect(screen.getByLabelText(strings.capture)).toBeOnTheScreen();
  });

  it.each([
    ['unreadable', strings.blurryTitle], ['no_ingredients', strings.otherSideTitle],
  ] as const)('explains %s and returns to the camera', async (kind, title) => {
    scan.mockResolvedValue({ kind, text: '' });
    show();
    await press(strings.capture);
    expect(screen.getByText(title)).toBeOnTheScreen();
    expect(handlers.onScanned).not.toHaveBeenCalled();
    await pressText(strings.again);
    expect(screen.getByLabelText(strings.capture)).toBeOnTheScreen();
  });

  it('offers typing when reading fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    scan.mockRejectedValue(new Error('boom'));
    show();
    await press(strings.capture);
    expect(screen.getByText(strings.failedTitle)).toBeOnTheScreen();
    await pressText(strings.write);
    expect(handlers.onWrite).toHaveBeenCalled();
  });

  it('drops an answer that arrives after cancelling', async () => {
    let answer: (result: ScanResult) => void = () => undefined;
    scan.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    show();
    await press(strings.capture);
    expect(screen.getByText(strings.reading)).toBeOnTheScreen();
    await pressText(strings.cancel);
    expect(LabelOcr.cancelReading).toHaveBeenCalled();
    await act(async () => answer(label));
    expect(handlers.onScanned).not.toHaveBeenCalled();
    expect(screen.getByLabelText(strings.capture)).toBeOnTheScreen();
  });

  it('takes one photo when the button is pressed twice', async () => {
    mockTakePicture.mockReturnValue(new Promise(() => undefined));
    show();
    const button = screen.getByLabelText(strings.capture);
    await act(async () => { fireEvent.press(button); fireEvent.press(button); });
    expect(mockTakePicture).toHaveBeenCalledTimes(1);
  });

  it('turns the light on and off', async () => {
    show();
    await press(strings.light);
    expect(screen.getByTestId('camera')).toHaveProp('accessibilityValue', { text: 'true' });
    await press(strings.light);
    expect(screen.getByTestId('camera')).toHaveProp('accessibilityValue', { text: 'false' });
  });

  it('deletes a photo that is not used, and only that', async () => {
    const view = show();
    await press(strings.capture);
    view.unmount();
    expect(LabelOcr.forgetPhoto).not.toHaveBeenCalled();
    scan.mockResolvedValue({ kind: 'unreadable' });
    show();
    await press(strings.capture);
    await pressText(strings.again);
    expect(LabelOcr.forgetPhoto).toHaveBeenCalledWith('file:///a.jpg');
  });

  it('says so where the phone cannot read text', async () => {
    jest.replaceProperty(LabelOcr, 'canReadLabels', false);
    Object.assign(mockPermission, { granted: false, canAskAgain: false });
    show();
    expect(screen.getByText(strings.unavailableTitle)).toBeOnTheScreen();
    expect(scan).not.toHaveBeenCalled();
  });
});

describe('camera permission', () => {
  it.each([true, false])('reads a library photo without camera permission (can ask again: %s)', async (canAskAgain) => {
    Object.assign(mockPermission, { granted: false, canAskAgain });
    pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///b.jpg', width: 1, height: 1 }] });
    show();

    await pressText('Fotoğraflardan seç');

    expect(mockRequest).not.toHaveBeenCalled();
    expect(scan).toHaveBeenCalledWith('file:///b.jpg');
    expect(handlers.onScanned).toHaveBeenCalledWith(label);
  });

  it('explains first, then asks', async () => {
    Object.assign(mockPermission, { granted: false });
    show();
    await pressText(strings.askAllow);
    expect(mockRequest).toHaveBeenCalled();
    await pressText(strings.writeInstead);
    expect(handlers.onWrite).toHaveBeenCalled();
  });

  it('leads to the settings after a lasting refusal and looks again on return', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const listen = jest.spyOn(AppState, 'addEventListener');
    Object.assign(mockPermission, { granted: false, canAskAgain: false });
    show();
    await pressText(strings.deniedSettings);
    expect(open).toHaveBeenCalled();
    listen.mock.calls.forEach(([event, handler]) => { if (event === 'change') handler('active'); });
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });
});

it('keeps the last scan in memory until it is cleared', () => {
  setScan(label);
  expect(getScan()).toBe(label);
  clearScan();
  expect(getScan()).toBeNull();
  expect(LabelOcr.forgetPhoto).toHaveBeenCalledWith('file:///a.jpg');
});

describe('reading without the button', () => {
  const partial = (text: string, uri: string): ScanResult => ({ kind: 'label', label: { ...(label as { label: object }).label, ingredientsText: text, complete: false, photo: { uri, width: 1, height: 1 } } as never });
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });
  const wait = (ms = 600) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

  it('hands over a label it could read whole, nobody pressing anything', async () => {
    await show();
    await wait();
    expect(mockTakePicture).toHaveBeenCalledWith(expect.objectContaining({ shutterSound: false }));
    expect(handlers.onScanned).toHaveBeenCalledWith(label);
  });

  it('passes over blurred photos and other sides in silence, and deletes them', async () => {
    scan.mockResolvedValueOnce({ kind: 'unreadable' }).mockResolvedValueOnce({ kind: 'no_ingredients', text: 'x' }).mockResolvedValue(label);
    await show();
    await wait(1_200);
    expect(screen.queryByText(strings.blurryTitle)).toBeNull();
    expect(LabelOcr.forgetPhoto).toHaveBeenCalledTimes(2);
    await wait();
    expect(handlers.onScanned).toHaveBeenCalledTimes(1);
  });

  it('takes a second look at a label with a missing line, then hands over the fuller one', async () => {
    scan.mockResolvedValueOnce(partial('Buğday unu, şeker, tuz', 'file:///1.jpg')).mockResolvedValueOnce(partial('Buğday', 'file:///2.jpg'));
    await show();
    await wait();
    expect(handlers.onScanned).not.toHaveBeenCalled();
    expect(screen.getByText(strings.steady)).toBeTruthy();
    await wait();
    expect(handlers.onScanned.mock.lastCall![0].label.ingredientsText).toBe('Buğday unu, şeker, tuz');
    expect(LabelOcr.forgetPhoto).toHaveBeenCalledWith('file:///2.jpg');
  });

  it('says its hints aloud on an iPhone, where a live region is silent', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    scan.mockResolvedValue(partial('Buğday', 'file:///1.jpg'));
    await show();
    await wait(400);
    expect(said.mock.calls.flat()).toEqual([strings.aim, strings.steady]);
    said.mockRestore();
  });

  it('drops a partial label when the live barcode changes', async () => {
    const first = partial('Buğday unu, şeker, tuz', 'file:///1.jpg');
    const second = partial('Mısır', 'file:///2.jpg');
    scan.mockResolvedValueOnce(first).mockResolvedValue(second);
    await show();
    await act(async () => mockBarcode('8690000000017'));
    await wait(400);
    await act(async () => mockBarcode('8690000000024'));
    expect(LabelOcr.forgetPhoto).toHaveBeenCalledWith('file:///1.jpg');
    await wait(350);
    expect(handlers.onScanned).not.toHaveBeenCalled();
    await wait(350);
    expect(handlers.onScanned.mock.lastCall![0].label.ingredientsText).toBe('Mısır');
  });

  it('keeps the list being read when the first barcode comes into view beside it', async () => {
    let done!: (result: ScanResult) => void;
    scan.mockReturnValueOnce(new Promise((resolve) => { done = resolve; }));
    await show();
    await wait(400);
    expect(scan).toHaveBeenCalledTimes(1);
    await act(async () => mockBarcode('8690000000017'));
    await act(async () => done(label));
    expect(handlers.onScanned.mock.lastCall![0].label).toMatchObject({ pack: { barcode: '8690000000017' } });
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it('drops a partial label when the front suggests a different product', async () => {
    const next: Recognised = { barcode: '8690000000024', name: 'Kraker', brand: null, found: null };
    scan.mockResolvedValueOnce(partial('Buğday unu, şeker, tuz', 'file:///1.jpg')).mockResolvedValue(partial('Mısır', 'file:///2.jpg'));
    jest.mocked(scanFront).mockResolvedValueOnce(null).mockResolvedValueOnce('Kraker');
    jest.mocked(sureOnFront).mockReturnValue(next);
    await render(<CameraScreen {...handlers} onRecognised={jest.fn()} />);
    await wait(750);
    expect(LabelOcr.forgetPhoto).toHaveBeenCalledWith('file:///1.jpg');
    await wait(350);
    expect(handlers.onScanned).not.toHaveBeenCalled();
  });

  it.each(['front', 'label'])('deletes the automatic photo when reading the %s throws', async (stage) => {
    (stage === 'front' ? jest.mocked(scanFront) : scan).mockRejectedValueOnce(new Error('x'));
    await render(<CameraScreen {...handlers} onRecognised={jest.fn()} />);
    await wait(400);
    expect(LabelOcr.forgetPhoto).toHaveBeenCalledWith('file:///a.jpg');
  });

  it.each([40, 3])('shows a shutter hint after the automatic limit (%i)', async (limit) => {
    const idle = 'Okuyamadım. Düğmeye basıp çek';
    scan.mockResolvedValueOnce(partial('Buğday', 'file:///1.jpg')).mockResolvedValue({ kind: 'unreadable' });
    if (limit === 3) mockTakePicture.mockResolvedValueOnce({ uri: 'file:///1.jpg' }).mockRejectedValue(new Error('x'));
    await show();
    await wait(400);
    expect(screen.getByText(strings.steady)).toBeTruthy();
    await wait(15_000);
    expect(mockTakePicture).toHaveBeenCalledTimes(limit === 3 ? 4 : 40);
    expect(screen.getByText(idle)).toBeTruthy();
    expect(screen.queryByText(strings.steady)).toBeNull();
    if (limit === 3) {
      await act(async () => mockBarcode('8690000000024'));
    } else {
      scan.mockResolvedValue({ kind: 'unreadable' });
      await press(strings.capture);
      await pressText(strings.again);
    }
    expect(screen.queryByText(idle)).toBeNull();
  });

  it('stops when the screen is left, and after three failures in a row', async () => {
    const { unmount } = await show();
    await unmount();
    await wait(3_000);
    expect(mockTakePicture).not.toHaveBeenCalled();
    mockTakePicture.mockRejectedValue(new Error('x'));
    await show();
    await wait(10_000);
    expect(mockTakePicture).toHaveBeenCalledTimes(3);
  });

  it('only offers a product whose name stands on the front', async () => {
    const found: Recognised = { barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: null };
    scan.mockResolvedValue({ kind: 'no_ingredients', text: 'Kakaolu gofret' });
    jest.mocked(byFront).mockResolvedValue([found]);
    const onRecognised = jest.fn();
    await render(<CameraScreen {...handlers} onRecognised={onRecognised} />);
    await wait(1_800);
    expect(byFront).toHaveBeenCalledTimes(1);
    expect(onRecognised).not.toHaveBeenCalled();
    expect(screen.getByText('Kakaolu gofret')).toBeTruthy();
  });

  it('knows the front from the quick reading, before the slow one, and says at once what it holds', async () => {
    const found: Recognised = { barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, picture: 'data:image/jpeg;base64,AA', found: { in: 'record', record: {} as never } };
    jest.mocked(scanFront).mockResolvedValue('Kakaolu gofret');
    jest.mocked(byFront).mockResolvedValue([found]);
    jest.mocked(glance).mockResolvedValue({ who: 'Elif', outcome: 'NOT_SUITABLE', why: 'süt' });
    const onRecognised = jest.fn();
    await render(<CameraScreen {...handlers} onRecognised={onRecognised} />);
    await wait(600);
    expect(scan).not.toHaveBeenCalled();
    expect(screen.getByText('Elif · Uygun değil · süt')).toBeTruthy();
    expect(onRecognised).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText(/Kakaolu gofret/));
    expect(onRecognised).toHaveBeenCalledWith(found);
  });

  it('shows the name from the list on the phone at once, and fills in what is recorded', async () => {
    const quick: Recognised = { barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: null };
    const full: Recognised = { ...quick, picture: 'data:image/jpeg;base64,AA', found: { in: 'record', record: {} as never } };
    let arrive: (found: Recognised) => void = () => {};
    jest.mocked(scanFront).mockResolvedValue('Kakaolu gofret');
    jest.mocked(sureOnFront).mockReturnValue(quick);
    jest.mocked(byBarcode).mockReturnValue(new Promise((done) => { arrive = done; }));
    const onRecognised = jest.fn();
    await render(<CameraScreen {...handlers} onRecognised={onRecognised} />);
    await wait(600);
    expect(screen.getByText('Kakaolu gofret')).toBeTruthy();
    expect(byFront).not.toHaveBeenCalled();
    await act(async () => { arrive(full); });
    await fireEvent.press(screen.getByLabelText(/Kakaolu gofret/));
    expect(onRecognised).toHaveBeenCalledWith(full);
  });

  it('gives way to the next pack, and offers nothing it is not sure of', async () => {
    const next: Recognised = { barcode: '8690000000024', name: 'Tuzlu kraker', brand: null, found: null };
    jest.mocked(byBarcode).mockResolvedValue(null);
    scan.mockResolvedValue({ kind: 'no_ingredients', text: 'b' });
    jest.mocked(scanFront).mockResolvedValueOnce('a').mockResolvedValueOnce('b').mockResolvedValue('c');
    jest.mocked(sureOnFront).mockImplementation((text) => (text === 'a' ? { ...next, barcode: '8690000000017', name: 'Kakaolu gofret' } : text === 'b' ? null : next));
    await render(<CameraScreen {...handlers} onRecognised={jest.fn()} />);
    await wait(500);
    expect(screen.getByText('Kakaolu gofret')).toBeTruthy();
    await wait(2_000);
    expect(screen.getByText('Tuzlu kraker')).toBeTruthy();
    expect(screen.queryByText('Kakaolu gofret')).toBeNull();
  });

  it('does not look for ingredients again and again on a front that stays in view', async () => {
    jest.mocked(scanFront).mockResolvedValue('Kakaolu gofret');
    jest.mocked(sureOnFront).mockReturnValue({ barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: null });
    jest.mocked(byBarcode).mockResolvedValue(null);
    await render(<CameraScreen {...handlers} onRecognised={jest.fn()} />);
    await wait(3_000);
    const quick = jest.mocked(scanFront).mock.calls.length;
    expect(quick).toBeGreaterThan(4);
    expect(scan.mock.calls.length).toBeLessThanOrEqual(quick / 4);
  });

  it('opens nothing when the screen was closed before the record came', async () => {
    let arrive: (found: Recognised | null) => void = () => {};
    jest.mocked(scanFront).mockResolvedValue('Kakaolu gofret');
    jest.mocked(sureOnFront).mockReturnValue({ barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: null });
    jest.mocked(byBarcode).mockReturnValue(new Promise((done) => { arrive = done; }));
    const onRecognised = jest.fn();
    const { unmount } = await render(<CameraScreen {...handlers} onRecognised={onRecognised} />);
    await wait(600);
    await fireEvent.press(screen.getByLabelText(/Kakaolu gofret/));
    await unmount();
    await act(async () => { arrive({ barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: { in: 'record', record: {} as never } }); });
    expect(onRecognised).not.toHaveBeenCalled();
  });

  it('does neither when that is switched off in the settings', async () => {
    changeSettings({ front: false });
    const { unmount } = await render(<CameraScreen {...handlers} onRecognised={jest.fn()} />);
    await wait(600);
    expect(scanFront).not.toHaveBeenCalled();
    expect(scan).toHaveBeenCalledTimes(1);
    await unmount();
    changeSettings({ autoRead: false });
    await render(<CameraScreen {...handlers} onRecognised={jest.fn()} />);
    await wait(2_000);
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it('reads the ingredients as before when the front names no product', async () => {
    jest.mocked(scanFront).mockResolvedValue('AFİYET OLSUN');
    await render(<CameraScreen {...handlers} onRecognised={jest.fn()} />);
    await wait(600);
    expect(scan).toHaveBeenCalledTimes(1);
  });
});

describe('recognising the product', () => {
  const named: Recognised = { barcode: '8690000000017', name: 'Kakaolu gofret', brand: 'Örnek', found: null };
  const recorded: Recognised = { ...named, barcode: '8690000000024', name: 'Tuzlu kraker', found: { in: 'record', record: {} as never } };
  const onRecognised = jest.fn();
  const open = () => render(<CameraScreen {...handlers} onRecognised={onRecognised} />);
  const see = (code: string) => act(async () => { mockBarcode(code); });

  it('opens the result by itself when the barcode already answers', async () => {
    jest.mocked(byBarcode).mockResolvedValue(recorded);
    jest.mocked(answers).mockResolvedValue(true);
    await open();
    await see(recorded.barcode);
    await see(recorded.barcode);
    expect(byBarcode).toHaveBeenCalledTimes(1);
    expect(onRecognised.mock.calls).toEqual([[recorded]]);
  });

  it('says the name and goes on reading when the record settles nothing', async () => {
    jest.mocked(byBarcode).mockResolvedValue(recorded);
    await open();
    await see(recorded.barcode);
    expect(onRecognised).not.toHaveBeenCalled();
    expect(screen.getByText(strings.packKnown('Tuzlu kraker'))).toBeTruthy();
  });

  it('does not open the pack of the last result again: while it stays in view, or for a second photo', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    jest.mocked(byBarcode).mockResolvedValue(recorded);
    jest.mocked(answers).mockResolvedValue(true);
    const { unmount } = await render(<CameraScreen {...handlers} onRecognised={onRecognised} last={{ barcode: recorded.barcode, again: false }} />);
    await see(recorded.barcode);
    clock.mockReturnValue(1_001_000);
    await see(recorded.barcode);
    expect(onRecognised).not.toHaveBeenCalled();
    clock.mockReturnValue(1_010_000);
    await see(recorded.barcode);
    expect(onRecognised).toHaveBeenCalledTimes(1);
    await unmount();
    await render(<CameraScreen {...handlers} onRecognised={onRecognised} last={{ barcode: recorded.barcode, again: true }} />);
    await see(recorded.barcode);
    expect(onRecognised).toHaveBeenCalledTimes(1);
    expect(screen.getByText(strings.packKnown('Tuzlu kraker'))).toBeTruthy();
    clock.mockRestore();
  });

  it('gives the barcode to the label photographed after it, known or not', async () => {
    await open();
    await see('8690000000031');
    expect(screen.getByText(strings.packNew)).toBeTruthy();
    await press(strings.capture);
    expect(handlers.onScanned.mock.lastCall![0].label.pack).toEqual({ barcode: '8690000000031', name: null });
  });

  it('forgets the barcode when it was seen too long ago: the pack in the hand can be another one', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await open();
    await see('8690000000031');
    clock.mockReturnValue(1_050_000);
    await press(strings.capture);
    expect(handlers.onScanned).toHaveBeenCalledWith(label);
    clock.mockRestore();
  });

  it('asks which product it is when the front was photographed, then goes on with its name', async () => {
    scan.mockResolvedValue({ kind: 'no_ingredients', text: 'ÖRNEK Kakaolu gofret' });
    jest.mocked(byFront).mockResolvedValue([named, recorded]);
    await open();
    await press(strings.capture);
    expect(byFront).toHaveBeenCalledWith('ÖRNEK Kakaolu gofret');
    expect(screen.getByText(strings.whichTitle(2))).toBeTruthy();
    await pressText('Kakaolu gofret');
    expect(screen.getByText(strings.packKnown('Kakaolu gofret'))).toBeTruthy();
    scan.mockResolvedValue(label);
    await press(strings.capture);
    expect(handlers.onScanned.mock.lastCall![0].label.pack).toEqual({ barcode: named.barcode, name: named.name });
  });

  it('knows a photographed front without the slow reading, and says what each product holds', async () => {
    jest.mocked(scanFront).mockResolvedValue('Tuzlu kraker');
    jest.mocked(byFront).mockResolvedValue([recorded]);
    jest.mocked(glance).mockResolvedValue({ who: null, outcome: 'CAUTION', why: 'tuz' });
    await open();
    await press(strings.capture);
    expect(scan).not.toHaveBeenCalled();
    expect(screen.getByText('Dikkat · tuz')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Tuzlu kraker/));
    expect(onRecognised).toHaveBeenCalledWith(recorded);
  });

  it('says to turn the pack when the front is no product we know, or none of them', async () => {
    scan.mockResolvedValue({ kind: 'no_ingredients', text: 'x' });
    await open();
    await press(strings.capture);
    expect(screen.getByText(strings.otherSideTitle)).toBeTruthy();
    await pressText(strings.again);
    jest.mocked(byFront).mockResolvedValue([named]);
    await press(strings.capture);
    changeSettings({ readUnknown: 'no' });
    await pressText(strings.none);
    expect(screen.getByText(strings.otherTitle)).toBeTruthy();
    await pressText(strings.again);
    // It was turned down once, so it is not proposed again.
    await press(strings.capture);
    expect(screen.queryByText('Kakaolu gofret')).toBeNull();
    expect(screen.getByText(strings.otherSideTitle)).toBeTruthy();
  });

  it('has a way out of a product that was taken for the pack in the hand', async () => {
    scan.mockResolvedValue({ kind: 'no_ingredients', text: 'x' });
    jest.mocked(byFront).mockResolvedValue([named, recorded]);
    changeSettings({ autoRead: false });
    await open();
    await press(strings.capture);
    await pressText('Kakaolu gofret');
    await pressText(strings.notThis);
    expect(screen.getByText(strings.aim)).toBeTruthy();
    scan.mockResolvedValue(label);
    await press(strings.capture);
    expect(handlers.onScanned).toHaveBeenCalledWith(label);
  });

  it('reads no barcode while only a number of the table is wanted', async () => {
    await render(<CameraScreen {...handlers} table={{ field: 'salt_g', onRead: jest.fn() }} />);
    await see('8690000000031');
    expect(byBarcode).not.toHaveBeenCalled();
  });
});

it('uses no forbidden words', () => {
  expect(Object.values(strings).flatMap((text) => findForbidden(typeof text === 'string' ? text : (text as (value: never) => string)(2 as never)))).toEqual([]);
});

describe('a product whose ingredients nobody recorded', () => {
  const named: Recognised = { barcode: '8690000000017', name: 'Kakaolu gofret', brand: 'Örnek', found: null };
  const full: Recognised = { ...named, found: { in: 'record', record: { label: {} } as never } };
  const onRecognised = jest.fn();
  const open = (more = {}) => render(<CameraScreen {...handlers} onRecognised={onRecognised} {...more} />);
  const see = () => act(async () => { mockBarcode(named.barcode); });
  const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  beforeEach(() => {
    jest.useFakeTimers();
    changeSettings({ autoRead: false });
    jest.mocked(byBarcode).mockResolvedValue(named);
  });
  afterEach(() => { jest.useRealTimers(); });

  it('says that it looks for them, keeps the camera open, and opens the product when they are there', async () => {
    let answer: (found: Recognised | null) => void = () => {};
    jest.mocked(withList).mockReturnValue(new Promise((done) => { answer = done; }));
    await open();
    await see();
    await wait(500);
    expect(screen.getByText(strings.packSeeking('Kakaolu gofret'))).toBeTruthy();
    expect(screen.getByTestId('camera')).toBeTruthy();
    expect(onRecognised).not.toHaveBeenCalled();
    await act(async () => answer(full));
    expect(onRecognised.mock.calls).toEqual([[full]]);
  });

  it('asks for the back when there are none to be found', async () => {
    await open();
    await see();
    await wait(500);
    expect(screen.getByText(strings.packKnown('Kakaolu gofret'))).toBeTruthy();
    expect(onRecognised).not.toHaveBeenCalled();
  });

  it('drops the answer for a pack that was put away, and never takes over from a label being read', async () => {
    let answer: (found: Recognised | null) => void = () => {};
    jest.mocked(withList).mockReturnValue(new Promise((done) => { answer = done; }));
    await open();
    await see();
    await wait(500);
    await pressText(strings.notThis);
    await act(async () => answer(full));
    expect(onRecognised).not.toHaveBeenCalled();
    expect(screen.getByText(strings.aim)).toBeTruthy();
  });

  it('does not look when the back was asked for', async () => {
    await open({ last: { barcode: '', again: true, pack: { barcode: named.barcode, name: named.name } } });
    await see();
    await wait(500);
    expect(withList).not.toHaveBeenCalled();
  });

  it('shows the way to what is recorded also when that settles nothing', async () => {
    jest.mocked(byBarcode).mockResolvedValue(full);
    await open();
    await see();
    expect(onRecognised).not.toHaveBeenCalled();
    await pressText('Kakaolu gofret');
    expect(onRecognised).toHaveBeenCalledWith(full);
  });
});

describe('a pack nobody knows', () => {
  const back: ScanResult = { kind: 'no_ingredients', text: 'YENİ GOFRET' };
  const read: Recognised = { barcode: '', name: 'Yeni gofret', brand: null, found: { in: 'record', record: { label: {} } as never } };
  const onRecognised = jest.fn();
  const open = () => render(<CameraScreen {...handlers} onRecognised={onRecognised} />);
  beforeEach(() => {
    jest.mocked(byFront).mockResolvedValue([]);
    jest.mocked(byBarcode).mockResolvedValue(null);
    jest.mocked(barcodeOn).mockResolvedValue(null);
    scan.mockResolvedValue(back);
    mockTakePicture.mockResolvedValue({ uri: 'file:///shot.jpg' });
  });
  const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

  it('asks once before a photo leaves the phone, then opens what was read', async () => {
    changeSettings({ autoRead: false });
    jest.mocked(readUnknown).mockResolvedValue([read]);
    await open();
    await press(strings.capture);
    await waitFor(() => expect(screen.getByText(strings.unknownTitle)).toBeTruthy());
    expect(readUnknown).not.toHaveBeenCalled();
    await pressText(strings.unknownYes);
    await waitFor(() => expect(onRecognised).toHaveBeenCalledWith(read));
    expect(getSettings().readUnknown).toBe('yes');
  });

  it('sends nothing after a no, and says what to do instead', async () => {
    changeSettings({ autoRead: false });
    await open();
    await press(strings.capture);
    await waitFor(() => expect(screen.getByText(strings.unknownTitle)).toBeTruthy());
    await pressText(strings.unknownNo);
    expect(screen.getByText(strings.otherSideTitle)).toBeTruthy();
    expect(getSettings().readUnknown).toBe('no');
    expect(readUnknown).not.toHaveBeenCalled();
  });

  it('asks about every photo of the library, also when the camera may send', async () => {
    changeSettings({ autoRead: false, readUnknown: 'yes' });
    pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///chat.jpg' }] } as never);
    await open();
    await press(strings.gallery);
    await waitFor(() => expect(screen.getByText(strings.unknownTitle)).toBeTruthy());
    expect(readUnknown).not.toHaveBeenCalled();
    await pressText(strings.unknownNo);
    expect(getSettings().readUnknown).toBe('yes');
  });

  it('says what to do when the language model reads nothing either', async () => {
    changeSettings({ autoRead: false, readUnknown: 'yes' });
    await open();
    await press(strings.capture);
    await waitFor(() => expect(screen.getByText(strings.otherSideTitle)).toBeTruthy());
    expect(readUnknown).toHaveBeenCalledTimes(1);
  });

  it.each(['cancel', 'close', 'unmount', 'automatic unmount'])('never sends prepared copies after %s', async (action) => {
    jest.useFakeTimers();
    try {
      const automatic = action === 'automatic unmount';
      changeSettings({ autoRead: automatic, readUnknown: 'yes' });
      const readPack = jest.fn().mockResolvedValue(null);
      const api = { readPack } as unknown as ApiClient;
      const actual = jest.requireActual<typeof import('../src/features/products/readUnknown')>('../src/features/products/readUnknown');
      let finish!: (copies: { photos: string[]; picture: string | null }) => void;
      const copies = jest.fn(() => new Promise<Awaited<ReturnType<typeof actual.copiesOf>>>((done) => { finish = done; }));
      jest.mocked(readUnknown).mockImplementationOnce((uri, question) => actual.readUnknown(uri, question, api, copies));
      const { unmount } = await open();
      if (automatic) await wait(1_200);
      else await press(strings.capture);
      expect(copies).toHaveBeenCalledTimes(1);
      if (action === 'cancel') await pressText(strings.cancel);
      else if (action === 'close') {
        await press(strings.close);
        expect(handlers.onClose).toHaveBeenCalled();
      } else await unmount();
      await act(async () => finish({ photos: ['QUJD'], picture: null }));
      expect(readPack).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('without a button: after a few photos that nobody could place it reads one, and offers what it read', async () => {
    jest.useFakeTimers();
    try {
      changeSettings({ readUnknown: 'yes' });
      jest.mocked(scanFront).mockResolvedValue(null);
      jest.mocked(readUnknown).mockResolvedValue([read]);
      await open();
      await wait(800);
      expect(readUnknown).not.toHaveBeenCalled();
      await wait(2_000);
      expect(readUnknown).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Yeni gofret')).toBeTruthy();
      expect(onRecognised).not.toHaveBeenCalled();
      await wait(5_000);
      expect(readUnknown).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('goes on to the language model when none of the products is the one, and leaves them out there', async () => {
    changeSettings({ autoRead: false, readUnknown: 'yes' });
    const wrong: Recognised = { barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: null };
    jest.mocked(byFront).mockResolvedValue([{ ...wrong, sure: true }]);
    const other: Recognised = { ...wrong, barcode: '8690000000024', name: 'Tuzlu kraker' };
    jest.mocked(readUnknown).mockResolvedValue([other, read]);
    await open();
    await press(strings.capture);
    await pressText(strings.none);
    await waitFor(() => expect(screen.getByText('Yeni gofret')).toBeTruthy());
    expect(jest.mocked(readUnknown).mock.calls).toEqual([['file:///shot.jpg', { barcode: null, front: true, not: new Set(['8690000000017']), cancelled: expect.any(Function) }]]);
    // Asked again, there is nobody left who could know: the ingredients settle it.
    await pressText(strings.none);
    expect(screen.getByText(strings.otherTitle)).toBeTruthy();
    expect(readUnknown).toHaveBeenCalledTimes(1);
  });

  it('lets the language model look before it asks about products the phone is not sure of', async () => {
    changeSettings({ autoRead: false, readUnknown: 'yes' });
    const unsure: Recognised = { barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: null };
    jest.mocked(byFront).mockResolvedValue([unsure]);
    jest.mocked(readUnknown).mockResolvedValueOnce([read]).mockResolvedValueOnce([]);
    const { unmount } = await open();
    await press(strings.capture);
    await waitFor(() => expect(onRecognised).toHaveBeenCalledWith(read));
    await unmount();
    // Without an answer the guesses of the phone are better than nothing.
    await open();
    await press(strings.capture);
    await waitFor(() => expect(screen.getByText('Kakaolu gofret')).toBeTruthy());
    // A sure one needs no language model.
    await unmount();
    jest.mocked(byFront).mockResolvedValue([{ ...unsure, name: 'Tuzlu kraker', sure: true }]);
    await open();
    await press(strings.capture);
    await waitFor(() => expect(screen.getAllByText('Tuzlu kraker').length).toBeGreaterThan(0));
    expect(readUnknown).toHaveBeenCalledTimes(2);
  });

  it('without a button: a product turned down is not offered again, and the language model reads at once', async () => {
    jest.useFakeTimers();
    try {
      changeSettings({ readUnknown: 'yes' });
      const wrong: Recognised = { barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: null };
      jest.mocked(scanFront).mockResolvedValue('Kakaolu gofret');
      jest.mocked(sureOnFront).mockReturnValue(wrong);
      jest.mocked(readUnknown).mockResolvedValue([read]);
      await open();
      await wait(600);
      await pressText(strings.notThis);
      await wait(900);
      expect(screen.queryByText('Kakaolu gofret')).toBeNull();
      expect(readUnknown).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Yeni gofret')).toBeTruthy();
    } finally {
      jest.mocked(sureOnFront).mockReset();
      jest.useRealTimers();
    }
  });

  it('without a button: asks when what was read could be several products', async () => {
    jest.useFakeTimers();
    try {
      changeSettings({ readUnknown: 'yes' });
      jest.mocked(scanFront).mockResolvedValue(null);
      jest.mocked(readUnknown).mockResolvedValue([{ ...read, barcode: '8690000000024', name: 'Tuzlu kraker' }, read]);
      await open();
      await wait(3_000);
      expect(screen.getByText(strings.whichTitle(2))).toBeTruthy();
      expect(screen.getByText('Tuzlu kraker')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  describe('the back of a product that is known already', () => {
    const jif = { barcode: '', name: 'Fıstık ezmesi', picture: 'data:image/jpeg;base64,AA' };
    const again = () => render(<CameraScreen {...handlers} onRecognised={onRecognised} last={{ barcode: '', again: true, pack: jif }} />);

    it('proposes no other product for its front, and says to turn it', async () => {
      changeSettings({ autoRead: false, readUnknown: 'yes' });
      jest.mocked(byFront).mockResolvedValue([{ barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: null, sure: true }]);
      await again();
      await press(strings.capture);
      await waitFor(() => expect(screen.getByText(strings.otherSideTitle)).toBeTruthy());
      expect(byFront).not.toHaveBeenCalled();
      // What it is was known; one more photo of the front would tell nobody anything.
      expect(readUnknown).not.toHaveBeenCalled();
    });

    it('keeps its name and picture when the language model reads the small print', async () => {
      changeSettings({ autoRead: false, readUnknown: 'yes' });
      scan.mockResolvedValue({ kind: 'unreadable' });
      jest.mocked(readUnknown).mockResolvedValue([{ ...read, name: null, found: { in: 'record', record: { barcode: '', name: null, label: {} } as never } }]);
      await again();
      await press(strings.capture);
      await waitFor(() => expect(onRecognised).toHaveBeenCalled());
      expect(onRecognised.mock.lastCall![0]).toMatchObject({ name: 'Fıstık ezmesi', picture: jif.picture, found: { record: { name: 'Fıstık ezmesi', photo: jif.picture } } });
      expect(jest.mocked(readUnknown).mock.lastCall![1]).toMatchObject({ front: false });
    });
  });

  it('sends the close-ups too when the side is full of print, though no ingredient list was found on it', async () => {
    changeSettings({ autoRead: false, readUnknown: 'yes' });
    scan.mockResolvedValue({ kind: 'no_ingredients', text: 'bugday unu seker', print: 480 });
    await open();
    await press(strings.capture);
    await waitFor(() => expect(readUnknown).toHaveBeenCalled());
    expect(jest.mocked(readUnknown).mock.lastCall![1]).toMatchObject({ front: false });
  });

  it('says what is next for a product from the library when the camera is not allowed', async () => {
    Object.assign(mockPermission, { granted: false });
    pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///a.jpg' }] } as never);
    jest.mocked(byFront).mockResolvedValue([{ barcode: '8690000000017', name: 'Kakaolu gofret', brand: null, found: null, sure: true }]);
    await open();
    await pressText(strings.gallery);
    await waitFor(() => expect(screen.getByText('Kakaolu gofret')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText(/Kakaolu gofret/));
    expect(screen.getByText('Kakaolu gofret')).toBeTruthy();
    expect(screen.getByText(strings.otherBody)).toBeTruthy();
    expect(screen.getByText(strings.gallery)).toBeTruthy();
  });

  describe('without a connection', () => {
    afterEach(() => noteReach(true));
    const offline = async () => { noteReach(false); return null; };

    it('never says that a barcode is not listed, and tries the same photo again', async () => {
      changeSettings({ autoRead: false, readUnknown: 'yes' });
      jest.mocked(barcodeOn).mockResolvedValue('8690000000017');
      jest.mocked(byBarcode).mockImplementationOnce(offline);
      await open();
      await press(strings.capture);
      await waitFor(() => expect(screen.getByText(strings.offlineTitle)).toBeTruthy());
      expect(screen.queryByText(strings.notListedTitle)).toBeNull();
      expect(readUnknown).not.toHaveBeenCalled();
      noteReach(true);
      jest.mocked(byBarcode).mockResolvedValue({ ...read, barcode: '8690000000017' });
      await pressText(strings.retry);
      await waitFor(() => expect(onRecognised).toHaveBeenCalled());
      expect(mockTakePicture).toHaveBeenCalledTimes(1);
    });

    it('sends the photo again without a second question when the connection broke on the way', async () => {
      changeSettings({ autoRead: false });
      jest.mocked(readUnknown).mockImplementationOnce(async () => { noteReach(false); return []; });
      await open();
      await press(strings.capture);
      await waitFor(() => expect(screen.getByText(strings.unknownTitle)).toBeTruthy());
      await pressText(strings.unknownYes);
      await waitFor(() => expect(screen.getByText(strings.offlineTitle)).toBeTruthy());
      jest.mocked(readUnknown).mockImplementationOnce(async () => { noteReach(true); return [read]; });
      await pressText(strings.retry);
      await waitFor(() => expect(onRecognised).toHaveBeenCalledWith(read));
    });
  });

  it('without a button it sends no photo of something without print', async () => {
    jest.useFakeTimers();
    try {
      changeSettings({ readUnknown: 'yes' });
      scan.mockResolvedValue({ kind: 'unreadable' });
      await open();
      await wait(6_000);
      expect(readUnknown).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
