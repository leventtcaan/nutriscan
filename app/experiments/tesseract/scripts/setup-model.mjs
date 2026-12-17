import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkModel, model, modelDirectory, modelFile, verifyModel } from '../src/model.mjs';

await mkdir(new URL('../results/', import.meta.url), { recursive: true });
await mkdir(modelDirectory, { recursive: true });
try {
  const hash = await checkModel();
  console.log(`Yerel Türkçe best modeli hazır. SHA-256: ${hash}`);
} catch {
  let installed = false;
  for (const url of model.downloadUrls) {
    try {
      console.log(`Türkçe model indiriliyor: ${url}`);
      const data = await downloadInParts(url);
      const hash = verifyModel(data);
      const partialFile = new URL('../.models/tur.traineddata.part', import.meta.url);
      await writeFile(partialFile, data);
      await rename(partialFile, modelFile);
      console.log(`Türkçe best modeli kuruldu. SHA-256: ${hash}`);
      installed = true;
      break;
    } catch (error) {
      console.error(`Model bu adresten alınamadı: ${error.message}`);
    }
  }
  if (!installed) {
    await rm(new URL('../.models/tur.traineddata.part', import.meta.url), { force: true });
    console.error('Model kurulamadı. Bağlantıyı kontrol edip npm run setup komutunu tekrar çalıştırın.');
    process.exitCode = 1;
  }
}

// Küçük parçalar, yavaş bağlantıda tüm dosyanın tekrar indirilmesini önler.
async function downloadInParts(url) {
  const partDirectory = new URL('../.models/parts/', import.meta.url);
  await mkdir(partDirectory, { recursive: true });
  const partSize = 128 * 1024;
  const count = Math.ceil(model.bytes / partSize);
  const parts = new Array(count);
  let next = 0;
  let complete = 0;
  let failed = false;
  const workers = await Promise.allSettled(Array.from({ length: 6 }, async () => {
    while (!failed && next < count) {
      const index = next++;
      const start = index * partSize;
      const end = Math.min(start + partSize, model.bytes) - 1;
      const partFile = new URL(`${index}.part`, partDirectory);
      let data;
      try {
        const saved = await readFile(partFile);
        if (saved.length === end - start + 1) data = saved;
      } catch { /* Henüz indirilmemiş parça. */ }
      for (let attempt = 0; !data && attempt < 3; attempt++) {
        try {
          let received;
          if (process.platform === 'win32') {
            received = await downloadWithCurl(url, start, end, new URL(`${index}.download`, partDirectory));
          } else {
            const response = await fetch(url, {
              headers: { Range: `bytes=${start}-${end}` },
              signal: AbortSignal.timeout(30000),
            });
            if (response.status !== 206 || response.headers.get('content-range') !== `bytes ${start}-${end}/${model.bytes}`) {
              throw new Error('Sunucu beklenen model parçasını döndürmedi.');
            }
            received = Buffer.from(await response.arrayBuffer());
          }
          if (received.length !== end - start + 1) throw new Error('Eksik model parçası.');
          await writeFile(partFile, received);
          data = received;
        } catch (error) {
          if (attempt === 2) { failed = true; throw error; }
        }
      }
      parts[index] = data;
      complete++;
      if (complete % 10 === 0 || complete === count) console.log(`Model: ${complete}/${count} parça hazır.`);
    }
  }));
  const rejected = workers.find((worker) => worker.status === 'rejected');
  if (rejected) throw rejected.reason;
  const data = Buffer.concat(parts);
  try { verifyModel(data); } catch (error) {
    for (let index = 0; index < count; index++) {
      await rm(new URL(`${index}.part`, partDirectory), { force: true });
    }
    throw error;
  }
  return data;
}

// Windows'un yerleşik curl aracı, bu ortamda Node TLS indirmelerinden daha kararlı.
async function downloadWithCurl(url, start, end, target) {
  const headers = new URL(`${target.href}.headers`);
  try {
    const status = await new Promise((resolve, reject) => {
      const process = spawn('curl.exe', [
        '--location', '--fail', '--silent', '--show-error', '--connect-timeout', '10',
        '--max-time', '45', '--range', `${start}-${end}`,
        '--dump-header', fileURLToPath(headers), '--output', fileURLToPath(target),
        '--write-out', '%{http_code}', url,
      ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      let error = '';
      process.stdout.on('data', (chunk) => { output += chunk; });
      process.stderr.on('data', (chunk) => { error += chunk; });
      process.on('error', reject);
      process.on('close', (code) => code === 0 ? resolve(output) : reject(new Error(error.trim() || `curl: ${code}`)));
    });
    const headerText = await readFile(headers, 'utf8');
    if (status !== '206' || !headerText.toLowerCase().includes(`content-range: bytes ${start}-${end}/${model.bytes}`)) {
      throw new Error('Sunucu beklenen model parçasını döndürmedi.');
    }
    return await readFile(target);
  } finally {
    await rm(target, { force: true });
    await rm(headers, { force: true });
  }
}
