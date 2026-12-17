import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import model from '../model.json' with { type: 'json' };

export { model };
export const modelDirectory = fileURLToPath(new URL('../.models/', import.meta.url));
export const modelFile = new URL(`../.models/${model.filename}`, import.meta.url);

export function verifyModel(data, expected = model) {
  if (data.length !== expected.bytes) throw new Error('Türkçe model dosyası eksik veya boyutu yanlış. npm run setup çalıştırın.');
  const blobHash = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
  if (blobHash !== expected.gitBlobSha1) throw new Error('Türkçe modelin dosya özeti sabitlenen sürümle uyuşmuyor. npm run setup çalıştırın.');
  const hash = createHash('sha256').update(data).digest('hex');
  if (expected.sha256 && hash !== expected.sha256) throw new Error('Türkçe modelin SHA-256 özeti yanlış. npm run setup çalıştırın.');
  return hash;
}

export async function checkModel() {
  let data;
  try { data = await readFile(modelFile); } catch {
    throw new Error('Yerel Türkçe model bulunamadı. Önce npm run setup çalıştırın.');
  }
  return verifyModel(data);
}
