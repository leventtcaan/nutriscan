import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recognizeImage } from '../src/recognize.ts';

test('ham OCR metnindeki Türkçe harfleri, büyük harfi ve satır sırasını korur', async () => {
  const lines = ['İÇİNDEKİLER: Buğday unu, süt, şeker.', 'ÇÖĞÜŞ çığöşü Iı İi', 'Glutensiz değil.'];
  const times = [100, 148.25];
  const result = await recognizeImage('file:///label.jpg', {
    isSupported: true,
    extractTextFromImage: async (uri) => {
      assert.equal(uri, 'file:///label.jpg');
      return lines;
    },
  }, () => times.shift());

  assert.equal(result.text, lines.join('\n'));
  assert.equal(result.durationMs, 48.25);
  assert.equal(result.lineCount, 3);
  assert.equal(result.empty, false);
});

test('boş OCR çıktısını başarılı bir metin gibi sunmaz', async () => {
  const result = await recognizeImage('file:///label.jpg', {
    isSupported: true,
    extractTextFromImage: async () => [],
  }, () => 0);

  assert.equal(result.empty, true);
  assert.equal(result.text, '');
});

test('yalnız boşluk içeren çıktıyı değiştirmeden boş olarak işaretler', async () => {
  const result = await recognizeImage('file:///label.jpg', {
    isSupported: true,
    extractTextFromImage: async () => ['  ', '\t'],
  }, () => 0);

  assert.equal(result.empty, true);
  assert.equal(result.text, '  \n\t');
});

test('desteklenmeyen cihazda OCR çağrısını başlatmaz', async () => {
  let called = false;
  await assert.rejects(recognizeImage('file:///label.jpg', {
    isSupported: false,
    extractTextFromImage: async () => { called = true; return []; },
  }), { code: 'unsupported' });
  assert.equal(called, false);
});

test('fotoğraf seçilmeden OCR çağrısını başlatmaz', async () => {
  await assert.rejects(recognizeImage('', {
    isSupported: true,
    extractTextFromImage: async () => { throw new Error('çağrılmamalı'); },
  }), { code: 'missing-image' });
});

test('motor hatasını boş metne dönüştürmez', async () => {
  const failure = new Error('native recognition failed');
  await assert.rejects(recognizeImage('file:///label.jpg', {
    isSupported: true,
    extractTextFromImage: async () => { throw failure; },
  }), (error) => error === failure);
});
