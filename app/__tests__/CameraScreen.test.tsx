import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { AppState, Linking } from 'react-native';
import * as LabelOcr from '../modules/label-ocr';
import { CameraScreen } from '../src/features/scan/CameraScreen';
import * as GoogleScan from '../src/features/scan/googleScan';
import { scanLabel, scanTable } from '../src/features/scan/scanLabel';
import { clearScan, getScan, setScan } from '../src/features/scan/scanStore';
import { strings } from '../src/features/scan/strings';
import type { ScanResult } from '../src/features/scan/types';
import { findForbidden } from '../src/i18n/forbidden';

const mockPermission = { granted: true, canAskAgain: true };
const mockRequest = jest.fn();
const mockRefresh = jest.fn();
const mockTakePicture = jest.fn();

jest.mock('expo-camera', () => {
  const { useImperativeHandle, useEffect } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    useCameraPermissions: () => [mockPermission, mockRequest, mockRefresh],
    CameraView: ({ ref, onCameraReady, enableTorch }: { ref: unknown; onCameraReady: () => void; enableTorch: boolean }) => {
      useImperativeHandle(ref, () => ({ takePictureAsync: mockTakePicture }));
      useEffect(() => onCameraReady(), []);
      return <View testID="camera" accessibilityValue={{ text: String(enableTorch) }} />;
    },
  };
});
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('../modules/label-ocr', () => ({ __esModule: true, canReadLabels: true, cancelReading: jest.fn(), forgetPhoto: jest.fn(), readLabel: jest.fn() }));
jest.mock('../src/features/scan/scanLabel', () => ({ scanLabel: jest.fn(), scanTable: jest.fn() }));

jest.mock('../src/features/scan/googleScan', () => ({
  __esModule: true, cloudOcrAvailable: false, scanGoogleLabel: jest.fn(),
}));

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
    scan.mockResolvedValue({ kind });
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

describe('Android Cloud Vision', () => {
  beforeEach(() => {
    jest.replaceProperty(LabelOcr, 'canReadLabels', false);
    jest.replaceProperty(GoogleScan, 'cloudOcrAvailable', true);
    mockTakePicture.mockResolvedValue({ uri: 'file:///a.jpg', width: 1000, height: 1000 });
  });

  afterEach(() => {
    jest.replaceProperty(GoogleScan, 'cloudOcrAvailable', false);
  });

  it('opens the crop frame and sends only after confirmation', async () => {
    jest.mocked(GoogleScan.scanGoogleLabel).mockResolvedValue(label);
    show();
    await press(strings.capture);

    expect(screen.getByTestId('ocr-crop-screen')).toBeOnTheScreen();
    expect(GoogleScan.scanGoogleLabel).not.toHaveBeenCalled();
    const layout = screen.getByTestId('ocr-preview-layout');
    fireEvent(layout, 'layout', { nativeEvent: { layout: { width: 244, height: 500 } } });
    const handle = screen.getByTestId('ocr-crop-topLeft');
    fireEvent(handle, 'responderGrant', { nativeEvent: { pageX: 22, pageY: 150 } });
    fireEvent(handle, 'responderRelease', { nativeEvent: { pageX: 62, pageY: 170 } });
    await press('Metni oku');

    expect(GoogleScan.scanGoogleLabel).toHaveBeenCalledWith(
      { uri: 'file:///a.jpg', width: 1000, height: 1000 },
      { originX: 200, originY: 100, width: 800, height: 900 },
      expect.anything(),
    );
    expect(scan).not.toHaveBeenCalled();
    expect(handlers.onScanned).toHaveBeenCalledWith(label);
  });

  it('cancels the crop without sending a request', async () => {
    show();
    await press(strings.capture);
    await press('Vazgeç');
    expect(GoogleScan.scanGoogleLabel).not.toHaveBeenCalled();
    expect(screen.getByLabelText(strings.capture)).toBeOnTheScreen();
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

it('uses no forbidden words', () => {
  expect(Object.values(strings).flatMap((text) => findForbidden(typeof text === 'string' ? text : text(2)))).toEqual([]);
});
