import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('../scripts/recognize.mjs', import.meta.url));
const fakeKey = 'test-only-not-a-real-api-key';

async function withFixture(check) {
  const root = resolve(tmpdir());
  const directory = await mkdtemp(join(root, 'nutriscan-vision-test-'));
  try {
    const image = join(directory, 'Türkçe etiket.png');
    const blockNetwork = join(directory, 'deny-network.mjs');
    await writeFile(image, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]));
    await writeFile(blockNetwork, "globalThis.fetch = () => { throw new Error('NETWORK_MUST_NOT_RUN'); };\n");
    const run = (args, key) => {
      const env = { ...process.env };
      delete env.GOOGLE_CLOUD_VISION_API_KEY;
      if (key) env.GOOGLE_CLOUD_VISION_API_KEY = key;
      return spawnSync(process.execPath, ['--import', pathToFileURL(blockNetwork).href, script, ...args], {
        encoding: 'utf8', cwd: directory, env, timeout: 10_000,
      });
    };
    await check({ image, directory, run });
  } finally {
    const target = resolve(directory);
    if (!target.startsWith(root + sep) || !basename(target).startsWith('nutriscan-vision-test-')) throw new Error('Geçersiz test temizleme yolu.');
    await rm(target, { recursive: true, force: true });
  }
}

test('önizleme anahtarsız ve ağsız çalışır; fotoğraf içeriğini veya anahtarı yazdırmaz', async () => {
  await withFixture(async ({ image, run }) => {
    for (const key of [undefined, fakeKey]) {
      const result = run([image, '--dry-run'], key);
      assert.equal(result.status, 0, result.stderr);
      const summary = JSON.parse(result.stdout);
      assert.equal(summary.sent, false);
      assert.equal(summary.images, 1);
      assert.equal(summary.plannedOcrUnits, 1);
      assert.equal(summary.feature, 'DOCUMENT_TEXT_DETECTION');
      assert.deepEqual(summary.languageHints, []);
      assert.equal(summary.imageBytes, 9);
      assert.equal(summary.imageSha256.length, 64);
      assert.ok(!result.stdout.includes(fakeKey));
      assert.ok(!result.stdout.includes('iVBORw'));
    }
  });
});

test('anahtar olmadan gönderim yapmaz ve gerekli değişkeni bildirir', async () => {
  await withFixture(async ({ image, run }) => {
    const result = run([image]);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes('GOOGLE_CLOUD_VISION_API_KEY tanımlı değil'));
    assert.equal(result.stdout, '');
  });
});

test('anahtarın komut argümanı olarak verilmesini ve uzak URL girdisini reddeder', async () => {
  await withFixture(async ({ image, run }) => {
    const invalidKeyArgument = run([image, `--api-key=${fakeKey}`]);
    assert.equal(invalidKeyArgument.status, 1);
    assert.ok(!invalidKeyArgument.stderr.includes(fakeKey));
    const url = run(['https://example.com/label.png', '--dry-run']);
    assert.equal(url.status, 1);
    assert.ok(url.stderr.includes('URL kabul edilmez'));
    assert.equal(run(['--help']).status, 0);
  });
});

test('klasör, boş ve PNG/JPEG olmayan dosyayı göndermeden reddeder', async () => {
  await withFixture(async ({ directory, run }) => {
    const invalid = join(directory, 'not-an-image.png');
    await writeFile(invalid, 'plain text');
    const empty = join(directory, 'empty.png');
    await writeFile(empty, '');
    for (const path of [directory, invalid, empty]) {
      const result = run([path, '--dry-run']);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
    }
  });
});
