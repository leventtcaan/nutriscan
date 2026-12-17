import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { readLocalImage } from '../src/files.mjs';
import { checkModel, model, modelDirectory } from '../src/model.mjs';
import { recognizeImage } from '../src/recognize.mjs';

try {
  const { values, positionals } = parseArgs({
    options: { psm: { type: 'string', default: '3' }, help: { type: 'boolean' } },
    allowPositionals: true,
  });
  if (values.help) {
    console.log('Kullanım: npm run recognize -- "C:\\fotoğraflar\\etiket.jpg" [--psm 3|6|11]');
  } else {
    if (positionals.length !== 1) throw new Error('Tek bir yerel fotoğraf yolu verin. Yardım: npm run recognize -- --help');
    const psm = Number(values.psm);
    if (![3, 6, 11].includes(psm)) throw new Error('PSM yalnız 3, 6 veya 11 olabilir.');
    const image = await readLocalImage(positionals[0]);
    const modelSha256 = await checkModel();
    const { createWorker } = await import('tesseract.js');
    const result = await recognizeImage(image, { createWorker, modelDirectory, psm });
    const require = createRequire(import.meta.url);
    console.error(`Tesseract.js ${require('tesseract.js/package.json').version} / core ${require('tesseract.js-core/package.json').version}`);
    console.error(`Model: ${model.family} / ${model.language} / PSM ${result.psm}`);
    console.error(`Model SHA-256: ${modelSha256}`);
    console.error(`Motor/model başlatma: ${result.initializationMs.toFixed(1)} ms · OCR çağrısı: ${result.durationMs.toFixed(1)} ms`);
    if (result.empty) console.error('Metin bulunamadı.');
    process.stdout.write(result.text);
  }
} catch (error) {
  console.error(`OCR denemesi başarısız: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
