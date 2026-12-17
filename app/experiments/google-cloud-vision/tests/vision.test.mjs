import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRequest, recognizeImage, VISION_ENDPOINT } from '../src/vision.mjs';

const image = Buffer.from('synthetic-image-bytes');
const apiKey = 'test-only-not-a-real-api-key';
const success = (annotation) => ({ ok: true, status: 200, json: async () => ({ responses: [annotation] }) });

test('bir fotoğrafı değiştirmeden yalnız tek OCR özelliğiyle gönderir', () => {
  const body = buildRequest(image);
  assert.equal(body.requests.length, 1);
  assert.deepEqual(body.requests[0].features, [{ type: 'DOCUMENT_TEXT_DETECTION' }]);
  assert.equal(Buffer.from(body.requests[0].image.content, 'base64').equals(image), true);
  assert.equal(body.requests[0].imageContext, undefined);
  assert.deepEqual(buildRequest(image, { feature: 'text', language: 'tr' }).requests[0], {
    image: { content: image.toString('base64') },
    features: [{ type: 'TEXT_DETECTION' }],
    imageContext: { languageHints: ['tr'] },
  });
});

test('API anahtarını URL ve gövdeye koymaz; ham Türkçe metni ve ağ süresini korur', async () => {
  let calls = 0;
  const text = 'İÇİNDEKİLER: Şeker, buğday, süt.\nç Ç ğ Ğ ı I i İ ö Ö ş Ş ü Ü\n';
  const ticks = [10, 135];
  const result = await recognizeImage(image, {
    apiKey, now: () => ticks.shift(),
    fetchImpl: async (url, options) => {
      calls++;
      assert.equal(url, VISION_ENDPOINT);
      assert.equal(new URL(url).search, '');
      assert.equal(options.method, 'POST');
      assert.equal(options.headers['x-goog-api-key'], apiKey);
      assert.ok(!options.body.includes(apiKey));
      assert.ok(options.signal instanceof AbortSignal);
      assert.deepEqual(JSON.parse(options.body), buildRequest(image));
      return success({ fullTextAnnotation: { text } });
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.text, text);
  assert.equal(result.empty, false);
  assert.equal(result.roundTripMs, 125);
});

test('TEXT_DETECTION için textAnnotations tam metin alanını destekler', async () => {
  const result = await recognizeImage(image, {
    apiKey, feature: 'text', fetchImpl: async () => success({ textAnnotations: [{ description: 'şeker\nsüt\n' }] }),
  });
  assert.equal(result.text, 'şeker\nsüt\n');
});

test('başarılı boş OCR sonucunu hata gibi göstermez', async () => {
  const result = await recognizeImage(image, { apiKey, fetchImpl: async () => success({}) });
  assert.equal(result.text, '');
  assert.equal(result.empty, true);
});

test('anahtar yoksa veya girdi/ayar geçersizse ağ isteği yapmaz', async () => {
  const fetchImpl = async () => assert.fail('Ağ isteği yapılmamalı');
  await assert.rejects(recognizeImage(image, { fetchImpl }), /GOOGLE_CLOUD_VISION_API_KEY/);
  await assert.rejects(recognizeImage(image, { apiKey: 'bad\r\nkey', fetchImpl }), /anahtar/);
  await assert.rejects(recognizeImage(Buffer.alloc(0), { apiKey, fetchImpl }), /Görüntü/);
  await assert.rejects(recognizeImage(image, { apiKey, feature: 'all', fetchImpl }), /document veya text/);
  await assert.rejects(recognizeImage(image, { apiKey, language: 'invalid', fetchImpl }), /dil/);
  await assert.rejects(recognizeImage(Buffer.alloc(8_000_000), { apiKey, fetchImpl }), /JSON/);
});

test('HTTP kota/izin hatasında otomatik tekrar yapmaz; sunucunun yankıladığı sırrı göstermez', async () => {
  for (const status of [400, 401, 403, 429, 500]) {
    let calls = 0;
    await assert.rejects(recognizeImage(image, {
      apiKey,
      fetchImpl: async () => {
        calls++;
        return { ok: false, status, json: async () => ({ error: { message: apiKey } }) };
      },
    }), (error) => error.message.includes(String(status)) && !error.message.includes(apiKey));
    assert.equal(calls, 1);
  }
});

test('HTTP 200 içindeki görüntü hatasını boş başarılı çıktı sanmaz', async () => {
  await assert.rejects(recognizeImage(image, {
    apiKey, fetchImpl: async () => success({ error: { code: 7, message: apiKey } }),
  }), (error) => error.message.includes('7') && !error.message.includes(apiKey));
});

test('ağ/zaman aşımı hatasında yalnız güvenli açıklama verir ve yeniden göndermez', async () => {
  let calls = 0;
  await assert.rejects(recognizeImage(image, {
    apiKey, fetchImpl: async () => { calls++; throw new Error(`transport ${apiKey}`); },
  }), (error) => /bağlantı/i.test(error.message) && !error.message.includes(apiKey));
  assert.equal(calls, 1);
  await assert.rejects(recognizeImage(image, {
    apiKey, fetchImpl: async () => { throw new DOMException(apiKey, 'TimeoutError'); },
  }), (error) => /zaman aşım/i.test(error.message) && !error.message.includes(apiKey));
});

test('bozuk JSON veya beklenmeyen yanıt biçimini boş metne dönüştürmez', async () => {
  for (const body of [{}, { responses: [] }, { responses: [null] }, { responses: [{ fullTextAnnotation: { text: 2 } }] }]) {
    await assert.rejects(recognizeImage(image, {
      apiKey, fetchImpl: async () => ({ ok: true, status: 200, json: async () => body }),
    }), /yanıt/);
  }
  await assert.rejects(recognizeImage(image, {
    apiKey, fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error(apiKey); } }),
  }), (error) => /yanıt/.test(error.message) && !error.message.includes(apiKey));
});
