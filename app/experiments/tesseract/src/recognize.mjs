import { createRequire } from 'node:module';
import { dirname } from 'node:path';

const require = createRequire(import.meta.url);

export async function recognizeImage(image, {
  createWorker,
  modelDirectory,
  psm = 3,
  now = () => performance.now(),
}) {
  if (!Buffer.isBuffer(image) || image.length === 0) {
    throw new Error('Görüntü boş olamaz; yerel dosyanın içeriği gerekli.');
  }
  if (![3, 6, 11].includes(psm)) throw new Error('PSM yalnız 3, 6 veya 11 olabilir.');
  const initializationStart = now();
  const worker = await createWorker('tur', 1, {
    langPath: modelDirectory,
    gzip: false,
    cacheMethod: 'none',
    workerPath: require.resolve('tesseract.js/src/worker-script/node/index.js'),
    corePath: dirname(require.resolve('tesseract.js-core/package.json')),
    // Worker hatası bekleyen çağrıyı zaten reddeder; ikinci bir event hatası fırlatılmasın.
    errorHandler: () => {},
  });
  const initializationMs = now() - initializationStart;
  try {
    await worker.setParameters({ tessedit_pageseg_mode: String(psm) });
    const start = now();
    const { data } = await worker.recognize(image);
    const durationMs = now() - start;
    return { text: data.text, empty: !data.text.trim(), durationMs, initializationMs, psm };
  } finally {
    await worker.terminate();
  }
}
