import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as LabelOcr from '../modules/label-ocr';
import { CameraScreen } from '../src/features/scan/CameraScreen';
import { scanLabel } from '../src/features/scan/scanLabel';
import { strings } from '../src/features/scan/strings';
import { changeSettings, DEFAULTS } from '../src/state/settings';

const mockTakePicture = jest.fn();
let mockBarcode: (data: string) => void = () => {};
const mockSteps: string[] = [];

jest.mock('expo-camera', () => {
  const { useImperativeHandle, useEffect } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn(), jest.fn()],
    CameraView: ({ ref, onCameraReady, onBarcodeScanned }: { ref: unknown; onCameraReady: () => void; onBarcodeScanned: (seen: { data: string }) => void }) => {
      mockBarcode = (data) => onBarcodeScanned({ data });
      useImperativeHandle(ref, () => ({ takePictureAsync: mockTakePicture }));
      useEffect(() => onCameraReady(), []);
      return <View testID="camera" />;
    },
  };
});
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('../modules/label-ocr', () => ({
  __esModule: true, canReadLabels: true, canFocusCamera: true, cancelReading: jest.fn(), forgetPhoto: jest.fn(),
  aimCamera: jest.fn(), focusCamera: jest.fn(), settleCamera: jest.fn(),
}));
jest.mock('../src/features/scan/barcode', () => ({ BARCODES: ['ean13'], barcodeOn: jest.fn() }));
jest.mock('../src/features/products/identify', () => ({ answers: jest.fn(async () => false), byBarcode: jest.fn(async () => null), byFront: jest.fn(async () => []), glance: jest.fn(async () => null), sureOnFront: jest.fn(), saysBrand: () => false }));
jest.mock('../src/features/products/readUnknown', () => ({ readUnknown: jest.fn(async () => []), byLanguageModel: () => true }));
jest.mock('../src/features/products/findList', () => ({ withList: jest.fn(async () => null), lacksList: () => false }));
jest.mock('../src/features/scan/scanLabel', () => ({ FRONT_LETTERS: 300, scanFront: jest.fn(async () => null), scanLabel: jest.fn(), scanTable: jest.fn() }));

const scan = jest.mocked(scanLabel);
const settle = jest.mocked(LabelOcr.settleCamera);
const aim = jest.mocked(LabelOcr.aimCamera);
const handlers = { onScanned: jest.fn(), onWrite: jest.fn(), onClose: jest.fn() };
const wait = (ms = 600) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const open = () => render(<CameraScreen {...handlers} onRecognised={jest.fn()} />);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockSteps.length = 0;
  changeSettings(DEFAULTS);
  mockTakePicture.mockImplementation(async () => { mockSteps.push('photo'); return { uri: 'file:///a.jpg' }; });
  settle.mockImplementation(async () => { mockSteps.push('settled'); return { settled: true, nearest: false }; });
  aim.mockResolvedValue(true);
  jest.mocked(LabelOcr.focusCamera).mockResolvedValue(true);
  scan.mockResolvedValue({ kind: 'unreadable' });
});
afterEach(() => { jest.useRealTimers(); });

it('lets the lens come to rest before every photo', async () => {
  await open();
  await wait();
  expect(mockSteps.slice(0, 2)).toEqual(['settled', 'photo']);
});

it('focuses on the place that was tapped and shows where', async () => {
  await open();
  await act(async () => { fireEvent(screen.getByTestId('focus', { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { width: 400, height: 800 } } }); });
  await act(async () => { fireEvent.press(screen.getByTestId('focus', { includeHiddenElements: true }), { nativeEvent: { locationX: 100, locationY: 600 } }); });
  expect(LabelOcr.focusCamera).toHaveBeenCalledWith(0.25, 0.75);
  expect(screen.getByTestId('focus-ring', { includeHiddenElements: true })).toBeTruthy();
});

it('stays wide for fronts and barcodes, and enlarges when the ingredients come next', async () => {
  changeSettings({ autoRead: false });
  await open();
  expect(aim).toHaveBeenLastCalledWith(false);
  await act(async () => { mockBarcode('8690000000031'); });
  expect(aim).toHaveBeenLastCalledWith(true);
});

it('says to move back, and enlarges, when nothing is read with the lens at its near end', async () => {
  settle.mockResolvedValue({ settled: true, nearest: true });
  await open();
  await wait();
  expect(screen.getByText(strings.back)).toBeTruthy();
  expect(aim).toHaveBeenLastCalledWith(true);
  settle.mockResolvedValue({ settled: true, nearest: false });
  await wait();
  expect(screen.queryByText(strings.back)).toBeNull();
});

it('says to come nearer when the print is too small on the photo', async () => {
  scan.mockResolvedValue({ kind: 'unreadable', tiny: true });
  await open();
  await wait();
  expect(screen.getByText(strings.nearer)).toBeTruthy();
});

it('lets the person choose the zoom', async () => {
  changeSettings({ autoRead: false });
  await open();
  await act(async () => { fireEvent.press(screen.getByLabelText(strings.zoom)); });
  expect(aim).toHaveBeenLastCalledWith(true);
  await act(async () => { fireEvent.press(screen.getByLabelText(strings.zoom)); });
  expect(aim).toHaveBeenLastCalledWith(false);
});

it('takes the photo anyway when the lens finds no rest or cannot be asked', async () => {
  settle.mockResolvedValue(null);
  await open();
  await wait();
  expect(mockTakePicture).toHaveBeenCalled();
});
