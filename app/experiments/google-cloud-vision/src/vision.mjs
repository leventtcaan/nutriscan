export const VISION_ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';
export const MAX_JSON_BYTES = 10_000_000;
const features = { document: 'DOCUMENT_TEXT_DETECTION', text: 'TEXT_DETECTION' };

export function buildRequest(image, { feature = 'document', language = 'auto' } = {}) {
  if (!Buffer.isBuffer(image) || image.length === 0) throw new Error('Görüntü boş olamaz.');
  if (!Object.hasOwn(features, feature)) throw new Error('OCR özelliği document veya text olmalı.');
  if (!['auto', 'tr'].includes(language)) throw new Error('OCR dili auto veya tr olmalı.');
  const request = {
    image: { content: image.toString('base64') },
    features: [{ type: features[feature] }],
  };
  if (language === 'tr') request.imageContext = { languageHints: ['tr'] };
  const body = { requests: [request] };
  if (Buffer.byteLength(JSON.stringify(body)) > MAX_JSON_BYTES) {
    throw new Error('Görüntünün base64 JSON isteği 10 MB sınırını aşıyor. Daha küçük bir PNG/JPEG kullanın.');
  }
  return body;
}

function connectionError(error) {
  return new Error(error?.name === 'TimeoutError' || error?.name === 'AbortError'
    ? 'Cloud Vision isteği zaman aşımına uğradı. Otomatik tekrar yapılmadı; tekrar gönderim yeni bir okuma olabilir.'
    : 'Cloud Vision bağlantısı kurulamadı veya kesildi. Otomatik tekrar yapılmadı.');
}

function httpError(status) {
  const hints = {
    400: 'API anahtarını ve görüntü/istek biçimini kontrol edin.',
    401: 'API kimlik doğrulamasını kontrol edin.',
    403: 'Cloud Vision API etkinliğini, anahtar kısıtlamalarını ve projenin faturalandırmasını kontrol edin.',
    429: 'Kota veya istek sınırı aşıldı. Otomatik tekrar yapılmadı.',
  };
  return new Error(`Cloud Vision HTTP ${Number.isInteger(status) ? status : 0}: ${hints[status] ?? 'Servis isteği tamamlayamadı. Otomatik tekrar yapılmadı.'}`);
}

export async function recognizeImage(image, {
  apiKey,
  feature = 'document',
  language = 'auto',
  fetchImpl = globalThis.fetch,
  now = () => performance.now(),
} = {}) {
  const body = buildRequest(image, { feature, language });
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new Error('GOOGLE_CLOUD_VISION_API_KEY tanımlı değil. README içindeki güvenli anahtar girişini kullanın; önizleme için npm run preview çalıştırın.');
  }
  if (/\s/.test(apiKey)) throw new Error('API anahtarı boşluk veya satır sonu içermemeli.');

  const start = now();
  let response;
  try {
    response = await fetchImpl(VISION_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
      redirect: 'error',
    });
  } catch (error) { throw connectionError(error); }
  // Sunucunun hata gövdesi anahtar veya başka istek bilgilerini yankılayabilir.
  if (!response.ok) throw httpError(response.status);
  let payload;
  try { payload = await response.json(); } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw connectionError(error);
    throw new Error('Cloud Vision yanıtı okunamadı. Otomatik tekrar yapılmadı.');
  }
  const roundTripMs = now() - start;
  if (!Array.isArray(payload?.responses) || payload.responses.length !== 1) {
    throw new Error('Cloud Vision beklenmeyen bir yanıt döndürdü.');
  }
  const annotation = payload.responses[0];
  if (!annotation || typeof annotation !== 'object' || Array.isArray(annotation)) {
    throw new Error('Cloud Vision görüntü yanıtı geçersiz.');
  }
  if (annotation.error) {
    const code = Number.isInteger(annotation.error.code) ? annotation.error.code : 'bilinmiyor';
    throw new Error(`Cloud Vision bu görüntüyü işleyemedi (kod ${code}). Anahtar/izin, kota ve görüntü biçimini kontrol edin. Otomatik tekrar yapılmadı.`);
  }
  let text = '';
  if (annotation.fullTextAnnotation !== undefined) {
    if (typeof annotation.fullTextAnnotation?.text !== 'string') throw new Error('Cloud Vision metin yanıtı geçersiz.');
    text = annotation.fullTextAnnotation.text;
  } else if (annotation.textAnnotations !== undefined) {
    if (!Array.isArray(annotation.textAnnotations)) throw new Error('Cloud Vision metin yanıtı geçersiz.');
    if (annotation.textAnnotations.length) {
      if (typeof annotation.textAnnotations[0]?.description !== 'string') throw new Error('Cloud Vision metin yanıtı geçersiz.');
      text = annotation.textAnnotations[0].description;
    }
  }
  return { text, empty: !text.trim(), roundTripMs, feature: features[feature], language };
}
