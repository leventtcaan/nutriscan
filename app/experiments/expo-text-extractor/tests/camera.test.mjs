import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { captureAndRecognize } from '../src/camera.ts';

const photo = { uri: 'file:///camera-label.jpg', width: 3024, height: 4032 };
const result = { text: 'İçindekiler: buğday, süt, şeker.', durationMs: 12, lineCount: 1, empty: false };

test('izin alır, kameradan çekilen etiketi önizler ve OCR’ı otomatik başlatır', async () => {
  const calls = [];
  const outcome = await captureAndRecognize({
    requestPermission: async () => { calls.push('permission'); return { granted: true, canAskAgain: true }; },
    capture: async () => { calls.push('camera'); return { canceled: false, assets: [photo] }; },
    onPhoto: (value) => { calls.push('preview'); assert.deepEqual(value, photo); },
    recognize: async (uri) => { calls.push('ocr'); assert.equal(uri, photo.uri); return result; },
  });
  assert.deepEqual(calls, ['permission', 'camera', 'preview', 'ocr']);
  assert.deepEqual(outcome, { kind: 'recognized', photo, result });
});

for (const canAskAgain of [true, false]) {
  test(`kamera izni reddedilirse kamerayı ve OCR’ı açmaz (yeniden sorulabilir: ${canAskAgain})`, async () => {
    const outcome = await captureAndRecognize({
      requestPermission: async () => ({ granted: false, canAskAgain }),
      capture: async () => { assert.fail('Kamera açılmamalı'); },
      onPhoto: () => { assert.fail('Önceki fotoğraf değiştirilmemeli'); },
      recognize: async () => { assert.fail('OCR çalışmamalı'); },
    });
    assert.deepEqual(outcome, { kind: 'permission-denied', canAskAgain });
  });
}

test('kamera iptal edilirse önceki fotoğrafı değiştirmez ve OCR başlatmaz', async () => {
  const outcome = await captureAndRecognize({
    requestPermission: async () => ({ granted: true, canAskAgain: true }),
    capture: async () => ({ canceled: true, assets: null }),
    onPhoto: () => { assert.fail('Önceki fotoğraf değiştirilmemeli'); },
    recognize: async () => { assert.fail('OCR çalışmamalı'); },
  });
  assert.deepEqual(outcome, { kind: 'canceled' });
});

test('kamera fotoğraf döndürmezse OCR’a boş girdi vermez', async () => {
  await assert.rejects(captureAndRecognize({
    requestPermission: async () => ({ granted: true, canAskAgain: true }),
    capture: async () => ({ canceled: false, assets: [] }),
    onPhoto: () => { assert.fail('Geçersiz fotoğraf gösterilmemeli'); },
    recognize: async () => { assert.fail('OCR çalışmamalı'); },
  }), /camera-image-missing/);
});

test('kamera hatasında OCR çalışmaz', async () => {
  const failure = new Error('camera unavailable');
  await assert.rejects(captureAndRecognize({
    requestPermission: async () => ({ granted: true, canAskAgain: true }),
    capture: async () => { throw failure; },
    onPhoto: () => { assert.fail('Fotoğraf değiştirilmemeli'); },
    recognize: async () => { assert.fail('OCR çalışmamalı'); },
  }), (error) => error === failure);
});

test('OCR hatasında fotoğraf önizlemesi korunur ve hata gizlenmez', async () => {
  const failure = new Error('recognition failed');
  let preview = null;
  await assert.rejects(captureAndRecognize({
    requestPermission: async () => ({ granted: true, canAskAgain: true }),
    capture: async () => ({ canceled: false, assets: [photo] }),
    onPhoto: (value) => { preview = value; },
    recognize: async () => { throw failure; },
  }), (error) => error === failure);
  assert.deepEqual(preview, photo);
});

test('kamera izni derlemede açık, mikrofon izni kapalıdır', async () => {
  const { expo } = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
  const [, options] = expo.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-image-picker');
  assert.equal(typeof options.cameraPermission, 'string');
  assert.ok(!expo.android.blockedPermissions.includes('android.permission.CAMERA'));
  assert.equal(options.microphonePermission, false);
  assert.ok(expo.android.blockedPermissions.includes('android.permission.RECORD_AUDIO'));
});
