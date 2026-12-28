const native = {
  readLabel: jest.fn().mockResolvedValue({ lines: [] }),
  cancelReading: jest.fn(),
  forgetPhoto: jest.fn(),
};

function load(platform: 'android' | 'ios', available = true) {
  jest.resetModules();
  jest.doMock('react-native', () => ({ Platform: { OS: platform } }));
  jest.doMock('expo-modules-core', () => ({ requireOptionalNativeModule: () => available ? native : null }));
  return require('../modules/label-ocr') as typeof import('../modules/label-ocr');
}

beforeEach(() => jest.clearAllMocks());

it('enables the local reader on both platforms when the native module is present', () => {
  expect(load('android').canReadLabels).toBe(true);
  expect(load('ios').canReadLabels).toBe(true);
});

it('keeps manual entry available in builds without the native reader', () => {
  expect(load('android', false).canReadLabels).toBe(false);
  expect(load('ios', false).canReadLabels).toBe(false);
});

it('still supports builds without the native module', async () => {
  const module = load('ios', false);
  expect(module.canReadLabels).toBe(false);
  await expect(module.readLabel('file:///photo.jpg')).rejects.toThrow('not available');
});

it('numbers requests and cancels every request started so far', async () => {
  const module = load('android');
  await module.readLabel('file:///one.jpg');
  await module.readLabel('file:///two.jpg');
  module.cancelReading();
  expect(native.readLabel.mock.calls).toEqual([['file:///one.jpg', 1], ['file:///two.jpg', 2]]);
  expect(native.cancelReading).toHaveBeenCalledWith(2);
  module.forgetPhoto('file:///one.jpg');
  expect(native.forgetPhoto).toHaveBeenCalledWith('file:///one.jpg');
});
