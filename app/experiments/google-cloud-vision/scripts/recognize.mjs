import { parseArgs } from 'node:util';
import { basename } from 'node:path';
import { createHash } from 'node:crypto';
import { readLocalImage } from '../src/files.mjs';
import { buildRequest, recognizeImage, VISION_ENDPOINT } from '../src/vision.mjs';

try {
  let args;
  try {
    args = parseArgs({
      options: {
        feature: { type: 'string', default: 'document' },
        language: { type: 'string', default: 'auto' },
        'dry-run': { type: 'boolean' },
        help: { type: 'boolean' },
      },
      allowPositionals: true,
    });
  } catch { throw new Error('Komut parametreleri geçersiz. Yardım: npm run recognize -- --help'); }
  const { values, positionals } = args;
  if (values.help) {
    console.log('Önizleme: npm run preview -- "C:\\fotoğraflar\\etiket.jpg"');
    console.log('Gönder/oku: npm run recognize -- "C:\\fotoğraflar\\etiket.jpg" [--feature document|text] [--language auto|tr]');
    console.log('recognize, seçtiğiniz fotoğrafı Google Cloud Vision API’ye gönderir. Anahtar yalnız GOOGLE_CLOUD_VISION_API_KEY ortam değişkeninden alınır.');
  } else {
    if (positionals.length !== 1) throw new Error('Tek bir yerel fotoğraf yolu verin. Yardım: npm run recognize -- --help');
    const image = await readLocalImage(positionals[0]);
    const options = { feature: values.feature, language: values.language };
    const request = buildRequest(image, options);
    const summary = {
      file: basename(positionals[0]),
      imageBytes: image.length,
      imageSha256: createHash('sha256').update(image).digest('hex'),
      feature: request.requests[0].features[0].type,
      languageHints: request.requests[0].imageContext?.languageHints ?? [],
      requestBytes: Buffer.byteLength(JSON.stringify(request)),
      images: 1,
      ocrFeatures: 1,
      plannedOcrUnits: 1,
      endpoint: VISION_ENDPOINT,
      sent: false,
    };
    if (values['dry-run']) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.error(`Cloud Vision: 1 görüntü / ${summary.feature} / dil ipucu: ${values.language}. İstek Google’a gönderilir; otomatik tekrar yapılmaz.`);
      const result = await recognizeImage(image, { ...options, apiKey: process.env.GOOGLE_CLOUD_VISION_API_KEY });
      console.error(`Görüntü SHA-256: ${summary.imageSha256}`);
      console.error(`API gidiş-dönüş süresi (ağ dahil): ${result.roundTripMs.toFixed(1)} ms`);
      if (result.empty) console.error('Metin bulunamadı.');
      process.stdout.write(result.text);
    }
  }
} catch (error) {
  console.error(`Cloud Vision denemesi başarısız: ${error instanceof Error ? error.message : 'Beklenmeyen yerel hata.'}`);
  process.exitCode = 1;
}
