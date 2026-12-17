import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function readLocalImage(path) {
  if (typeof path !== 'string' || !path.trim() || /^[a-z][a-z\d+.-]+:/i.test(path)) {
    throw new Error('Fotoğraf için bir yerel dosya yolu verin; URL kabul edilmez.');
  }
  const absolutePath = resolve(path);
  let info;
  try { info = await stat(absolutePath); } catch {
    throw new Error('Fotoğraf dosyası bulunamadı.');
  }
  if (!info.isFile()) throw new Error('Fotoğraf yolu bir dosya olmalı.');
  const data = await readFile(absolutePath);
  if (!data.length) throw new Error('Fotoğraf dosyası boş.');
  return data;
}
