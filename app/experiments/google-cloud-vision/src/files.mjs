import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { MAX_JSON_BYTES } from './vision.mjs';

export async function readLocalImage(path) {
  if (typeof path !== 'string' || !path.trim() || /^[a-z][a-z\d+.-]+:/i.test(path)) {
    throw new Error('Bir yerel PNG/JPEG dosyası verin; URL kabul edilmez.');
  }
  const absolutePath = resolve(path);
  let info;
  try { info = await stat(absolutePath); } catch { throw new Error('Görüntü dosyası bulunamadı.'); }
  if (!info.isFile()) throw new Error('Görüntü yolu bir dosya olmalı.');
  if (!info.size) throw new Error('Görüntü dosyası boş.');
  if (info.size > MAX_JSON_BYTES) throw new Error('Görüntü bu aracın JSON istek sınırı için fazla büyük.');
  const bytes = await readFile(absolutePath);
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (!png && !jpeg) throw new Error('Bu deneme aracı yalnız PNG/JPEG dosyalarını kabul eder.');
  return bytes;
}
