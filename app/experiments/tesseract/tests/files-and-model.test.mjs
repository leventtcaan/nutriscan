import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readLocalImage } from '../src/files.mjs';
import { verifyModel } from '../src/model.mjs';

test('yerel fotoğrafın baytlarını değiştirmeden okur; boş, eksik ve klasör girdilerini reddeder', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nutriscan-ocr-test-'));
  try {
    const file = join(directory, 'Türkçe etiket.png');
    const bytes = Buffer.from([0, 1, 2, 255]);
    await writeFile(file, bytes);
    assert.deepEqual(await readLocalImage(file), bytes);
    await writeFile(file, '');
    await assert.rejects(readLocalImage(file), /boş/);
    await assert.rejects(readLocalImage(join(directory, 'missing.png')), /bulunamadı/);
    await mkdir(join(directory, 'folder'));
    await assert.rejects(readLocalImage(join(directory, 'folder')), /dosya olmalı/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('ağ ve data adreslerini dosya olarak açmaz', async () => {
  for (const value of ['', 'https://example.com/a.png', 'file:///a.png', 'data:image/png;base64,abc']) {
    await assert.rejects(readLocalImage(value), /yerel dosya/);
  }
});

test('eksik veya aynı boyutta değiştirilmiş modeli kabul etmez', () => {
  const expected = { bytes: 3, gitBlobSha1: 'f2ba8f84ab5c1bce84a7b441cb1959cfc7093b7f' };
  assert.equal(verifyModel(Buffer.from('abc'), expected), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.throws(() => verifyModel(Buffer.from('ab'), expected), /boyutu yanlış/);
  assert.throws(() => verifyModel(Buffer.from('abd'), expected), /dosya özeti/);
});
