import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { planBatch, runBatch } from '../src/batch.mjs';

async function fixture(check) {
  const root = await mkdtemp(join(tmpdir(), 'nutriscan-vision-batch-'));
  try {
    const imagesDir = join(root, 'resimler');
    const resultsDir = join(root, 'results');
    await mkdir(imagesDir);
    await mkdir(resultsDir);
    for (let n = 1; n <= 20; n++) {
      await writeFile(join(imagesDir, `resim_${n}.png`), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, n]));
    }
    await check({ imagesDir, resultsDir });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('20 dosyayı sayısal sırayla planlar; eksik veya yinelenen numarayı göndermeden reddeder', async () => {
  await fixture(async ({ imagesDir, resultsDir }) => {
    const plan = await planBatch({ imagesDir, resultsDir });
    assert.deepEqual(plan.map(x => x.id), Array.from({ length: 20 }, (_, n) => `resim_${n + 1}`));
    assert.equal(plan[0].imageSha256.length, 64);
    await writeFile(join(imagesDir, 'resim_1.jpeg'), Buffer.from([255, 216, 255, 0]));
    await assert.rejects(planBatch({ imagesDir, resultsDir }), /resim_1/);
    await rm(join(imagesDir, 'resim_1.jpeg'));
    await rm(join(imagesDir, 'resim_20.png'));
    await assert.rejects(planBatch({ imagesDir, resultsDir }), /resim_20/);
  });
});

test('anahtarsız toplu okuma ağ çağrısı yapmaz', async () => {
  await fixture(async dirs => {
    let calls = 0;
    await assert.rejects(runBatch({ ...dirs, recognize: async () => { calls++; } }), /GOOGLE_CLOUD_VISION_API_KEY/);
    assert.equal(calls, 0);
  });
});

test('her görseli bir kez okur, ham Türkçe metni kaydeder ve yeniden çalıştırmada tekrar göndermez', async () => {
  await fixture(async dirs => {
    let calls = 0;
    const text = 'İçindekiler: Şeker, süt, fındık.\n```\n';
    const recognize = async (_image, options) => {
      calls++;
      assert.equal(options.feature, 'document');
      assert.equal(options.language, 'auto');
      return { text, empty: false, roundTripMs: 123.4, feature: 'DOCUMENT_TEXT_DETECTION', language: 'auto' };
    };
    await runBatch({ ...dirs, apiKey: 'test-only-key', recognize });
    assert.equal(calls, 20);
    const saved = JSON.parse(await readFile(join(dirs.resultsDir, 'json', 'resim_1.json'), 'utf8'));
    assert.equal(saved.text, text);
    assert.equal(saved.status, 'completed');
    assert.ok(!JSON.stringify(saved).includes('test-only-key'));
    const markdown = await readFile(join(dirs.resultsDir, 'md', 'resim_1.md'), 'utf8');
    assert.ok(markdown.includes(text));
    assert.ok(markdown.includes('````text'));
    const index = await readFile(join(dirs.resultsDir, 'README.md'), 'utf8');
    assert.ok(index.includes('20/20'));
    assert.ok(index.includes('(md/resim_1.md)'));
    assert.ok(!index.includes('onceki-denemeler'));
    await runBatch({ ...dirs, apiKey: 'test-only-key', recognize });
    assert.equal(calls, 20);
    await writeFile(join(dirs.imagesDir, 'resim_20.png'), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 99]));
    await assert.rejects(runBatch({ ...dirs, apiKey: 'test-only-key', recognize }), /resim_20/);
    assert.equal(calls, 20);
  });
});

test('API hatasında durur; hatalı veya yarıda kalmış isteği otomatik tekrarlamaz', async () => {
  await fixture(async dirs => {
    let calls = 0;
    const recognize = async () => { calls++; throw new Error('Cloud Vision HTTP 403'); };
    await assert.rejects(runBatch({ ...dirs, apiKey: 'test-only-key', recognize }), /403/);
    assert.equal(calls, 1);
    const saved = JSON.parse(await readFile(join(dirs.resultsDir, 'json', 'resim_1.json'), 'utf8'));
    assert.equal(saved.status, 'failed');
    await assert.rejects(runBatch({ ...dirs, apiKey: 'test-only-key', recognize }), /resim_1/);
    assert.equal(calls, 1);
    saved.status = 'started';
    await writeFile(join(dirs.resultsDir, 'json', 'resim_1.json'), JSON.stringify(saved));
    await assert.rejects(runBatch({ ...dirs, apiKey: 'test-only-key', recognize }), /resim_1/);
    assert.equal(calls, 1);
  });
});
