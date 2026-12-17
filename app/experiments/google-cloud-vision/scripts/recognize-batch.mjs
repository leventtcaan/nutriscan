import { fileURLToPath } from 'node:url';
import { planBatch, runBatch } from '../src/batch.mjs';

const directories = {
  imagesDir: fileURLToPath(new URL('../../resimler/', import.meta.url)),
  resultsDir: fileURLToPath(new URL('../results/', import.meta.url)),
};

try {
  if (process.argv.slice(2).some(arg => arg !== '--dry-run')) throw new Error('Yalnız --dry-run seçeneği kabul edilir.');
  if (process.argv.includes('--dry-run')) {
    const plan = await planBatch(directories);
    console.log(JSON.stringify({ sent: false, feature: 'DOCUMENT_TEXT_DETECTION', language: 'auto',
      plannedOcrUnits: plan.filter(x => !x.existing).length,
      images: plan.map(x => ({ id: x.id, file: x.file, imageBytes: x.image.length, imageSha256: x.imageSha256, status: x.existing?.status ?? 'bekliyor' })),
    }, null, 2));
  } else {
    await runBatch({ ...directories, apiKey: process.env.GOOGLE_CLOUD_VISION_API_KEY, log: console.log });
    console.log('20/20 sonuç kaydı hazır: results/README.md');
  }
} catch (error) {
  console.error(`Toplu Cloud Vision denemesi: ${error.message}`);
  process.exitCode = 1;
}
