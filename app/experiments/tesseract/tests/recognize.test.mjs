import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recognizeImage } from '../src/recognize.mjs';

function engine(text, failure) {
  const calls = [];
  return {
    calls,
    createWorker: async (...args) => {
      calls.push(['create', ...args]);
      return {
        setParameters: async (parameters) => { calls.push(['parameters', parameters]); },
        recognize: async (image) => {
          calls.push(['recognize', image]);
          if (failure) throw failure;
          return { data: { text } };
        },
        terminate: async () => { calls.push(['terminate']); },
      };
    },
  };
}

test('Türkçe harfleri, satırları ve boşlukları ham çıktıda korur', async () => {
  const raw = 'İÇİNDEKİLER: ŞEKER, buğday, süt.\nç Ç ğ Ğ ı I i İ ö Ö ş Ş ü Ü\n';
  const fake = engine(raw);
  const image = Buffer.from('synthetic-image');
  const ticks = [0, 50, 60, 82];
  const result = await recognizeImage(image, {
    createWorker: fake.createWorker, modelDirectory: '/local/models', now: () => ticks.shift(),
  });
  assert.equal(result.text, raw);
  assert.equal(result.empty, false);
  assert.equal(result.initializationMs, 50);
  assert.equal(result.durationMs, 22);
  assert.equal(fake.calls.find(([name]) => name === 'recognize')[1], image);
  assert.equal(fake.calls.at(-1)[0], 'terminate');
});

test('yalnız yerel Türkçe modelle LSTM kullanır, ağdan model aramaz ve önbellek yazmaz', async () => {
  const fake = engine('şeker');
  await recognizeImage(Buffer.from('image'), { createWorker: fake.createWorker, modelDirectory: '/local/models' });
  const [, language, oem, options] = fake.calls[0];
  assert.equal(language, 'tur');
  assert.equal(oem, 1);
  assert.equal(options.langPath, '/local/models');
  assert.equal(options.gzip, false);
  assert.equal(options.cacheMethod, 'none');
  assert.deepEqual(fake.calls[1], ['parameters', { tessedit_pageseg_mode: '3' }]);
});

test('boş çıktıyı işaretler, ham boşlukları değiştirmez', async () => {
  const fake = engine(' \n');
  const result = await recognizeImage(Buffer.from('image'), { createWorker: fake.createWorker, modelDirectory: '/local/models' });
  assert.equal(result.text, ' \n');
  assert.equal(result.empty, true);
});

test('OCR hatasını gizlemez ve işçiyi hata durumunda da kapatır', async () => {
  const failure = new Error('recognition failed');
  const fake = engine('', failure);
  await assert.rejects(recognizeImage(Buffer.from('image'), {
    createWorker: fake.createWorker, modelDirectory: '/local/models',
  }), (error) => error === failure);
  assert.equal(fake.calls.at(-1)[0], 'terminate');
});

test('dosya yolu veya URL yerine yalnız bellekteki görüntüyü kabul eder', async () => {
  for (const image of ['', 'https://example.com/label.png', Buffer.alloc(0)]) {
    await assert.rejects(recognizeImage(image, {
      createWorker: async () => assert.fail('Motor başlamamalı'), modelDirectory: '/local/models',
    }), /Görüntü/);
  }
});

test('karşılaştırma için seçilen sayfa bölme ayarını uygular', async () => {
  const fake = engine('içindekiler');
  await recognizeImage(Buffer.from('image'), {
    createWorker: fake.createWorker, modelDirectory: '/local/models', psm: 6,
  });
  assert.deepEqual(fake.calls[1], ['parameters', { tessedit_pageseg_mode: '6' }]);
});
