import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readLocalImage } from './files.mjs';
import { buildRequest, recognizeImage } from './vision.mjs';

const feature = 'DOCUMENT_TEXT_DETECTION';

export async function planBatch({ imagesDir, resultsDir }) {
  const names = await readdir(imagesDir);
  const plan = [];
  for (let n = 1; n <= 20; n++) {
    const id = `resim_${n}`;
    const matches = names.filter(name => new RegExp(`^${id}\\.(png|jpe?g)$`, 'i').test(name));
    if (matches.length !== 1) throw new Error(`${id}: tam bir PNG/JPEG dosyası gerekli; bulunan: ${matches.length}.`);
    const file = matches[0];
    const image = await readLocalImage(join(imagesDir, file));
    buildRequest(image); // Bütün dosyalar ilk ücretli istekten önce doğrulanır.
    const imageSha256 = createHash('sha256').update(image).digest('hex');
    let existing;
    try {
      existing = JSON.parse(await readFile(join(resultsDir, 'json', `${id}.json`), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error(`${id}: mevcut sonuç kaydı okunamadı; üzerine yazılmadı.`);
    }
    if (existing && (existing.id !== id || existing.imageSha256 !== imageSha256 || existing.feature !== feature || existing.language !== 'auto')) {
      throw new Error(`${id}: önceki kayıt ile görüntü/ayarlar farklı; üzerine yazılmadı.`);
    }
    if (existing && (!['completed', 'started', 'failed'].includes(existing.status) || (existing.status === 'completed' && typeof existing.text !== 'string'))) {
      throw new Error(`${id}: mevcut sonuç kaydı geçersiz; üzerine yazılmadı.`);
    }
    plan.push({ id, file, image, imageSha256, existing });
  }
  return plan;
}

function markdown(record) {
  const text = record.text ?? '';
  const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(m => m[0].length + 1)));
  return `# ${record.id} — Google Cloud Vision\n\n` +
    `- Kaynak: kullanıcının sağladığı yerel fotoğraf, \`app/experiments/resimler/${record.file}\`.\n` +
    `- Görüntü SHA-256: \`${record.imageSha256}\`. Boyut: ${record.imageBytes} bayt.\n` +
    `- İstek başlangıcı (UTC): ${record.startedAt}.\n` +
    (record.finishedAt ? `- Kayıt bitişi (UTC): ${record.finishedAt}.\n` : '') +
    `- Özellik: \`${feature}\`. Dil: \`auto\` (dil ipucu gönderilmedi).\n` +
    `- Durum: \`${record.status}\`. Bir görüntü, bir OCR özelliği; otomatik tekrar yok.\n` +
    (record.status === 'completed' ? `- Ağ dahil API gidiş-dönüşü: **${record.roundTripMs.toFixed(1)} ms**. Metin boş: ${record.empty ? 'evet' : 'hayır'}.\n` : '') +
    (record.error ? `- Hata: ${record.error}\n` : '') +
    `- Cloud Vision model sürümü API tarafından bildirilmedi. Referans/CER: [..].\n\n` +
    (record.status === 'completed' ? `## Ham çıktı\n\n${fence}text\n${text}${text.endsWith('\n') ? '' : '\n'}${fence}\n\nHam metin düzeltilmedi. Son satırda eksik satır sonu varsa yalnız Markdown bloğunu kapatmak için eklendi; JSON kaydındaki \`text\` birebir yanıttır.\n` : 'Başarılı OCR çıktısı yok. Yeniden gönderim yapılmadan önce istek durumu kontrol edilmeli.\n');
}

async function writeIndex(plan, resultsDir) {
  const completed = plan.filter(x => x.existing?.status === 'completed').length;
  const rows = plan.map(x => {
    const result = x.existing;
    const link = result ? `[${x.id}](md/${x.id}.md)` : x.id;
    return `| ${link} | ${result?.status ?? 'bekliyor'} | ${result?.status === 'completed' ? result.roundTripMs.toFixed(1) : '—'} |`;
  }).join('\n');
  await writeFile(join(resultsDir, 'README.md'), `# Google Cloud Vision — 20 görsel\n\n` +
    `Başarılı kayıt: **${completed}/20**. Güncelleme (UTC): ${new Date().toISOString()}.\n\n` +
    `Her görsel için \`DOCUMENT_TEXT_DETECTION\`, otomatik dil, tek görüntü/tek özellik kullanılır. Kırpma, ölçekleme ve metin düzeltmesi uygulanmaz.\n\n` +
    `| Görsel / sonuç | Durum | Ağ dahil süre (ms) |\n|---|---|---:|\n${rows}\n\n` +
    `Okunabilir kayıtlar \`md/resim_N.md\`, ham metin ve ölçümler \`json/resim_N.json\` altındadır. Anahtar kaydedilmez. Başarılı kayıtlar tekrar gönderilmez; yarım kalan/hatalı istek otomatik tekrarlanmaz.\n\n` +
    `Süreler tekil ağ dahil API ölçümleridir; telefon veya saf OCR süresi değildir. İnsan tarafından doğrulanmış referans bulunmadığından CER hesaplanmadı. Kullanıcı 16 Aralık 2026'da Cloud Vision hizmetini seçti; #28 karar kaydı ve PLAN.md kutusu tamamlandı. Bu seçim CER ile kanıtlanmış doğruluk iddiası değildir; ana uygulama entegrasyonu #36 kapsamındadır.\n\n` +
    `resim_1 Monster, resim_2 Eti görselidir.\n`, 'utf8');
}

export async function runBatch({ imagesDir, resultsDir, apiKey, recognize = recognizeImage, log = () => {} }) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || /\s/.test(apiKey)) {
    throw new Error('GOOGLE_CLOUD_VISION_API_KEY tanımlı değil veya geçersiz. Güvenli anahtar girişini kullanın.');
  }
  const plan = await planBatch({ imagesDir, resultsDir });
  for (const item of plan) {
    if (item.existing && item.existing.status !== 'completed') {
      throw new Error(`${item.id}: önceki istek ${item.existing.status} durumunda. Otomatik tekrar yapılmadı; yeniden göndermeden önce kaydı inceleyin.`);
    }
  }
  await mkdir(join(resultsDir, 'json'), { recursive: true });
  await mkdir(join(resultsDir, 'md'), { recursive: true });
  // Yeniden başlatmada mevcut başarılı JSON kaydından Markdown da onarılır.
  for (const item of plan.filter(x => x.existing)) {
    await writeFile(join(resultsDir, 'md', `${item.id}.md`), markdown(item.existing), 'utf8');
  }
  await writeIndex(plan, resultsDir);
  for (const item of plan) {
    if (item.existing) { log(`${item.id}: mevcut başarılı kayıt korundu; gönderilmedi.`); continue; }
    const record = {
      id: item.id, file: item.file, imageSha256: item.imageSha256, imageBytes: item.image.length,
      feature, language: 'auto', startedAt: new Date().toISOString(), status: 'started',
    };
    const jsonPath = join(resultsDir, 'json', `${item.id}.json`);
    // Ağ çağrısından önce özel kayıt: eşzamanlı/yarıda kalmış komut çift ücretli istek oluşturmaz.
    await writeFile(jsonPath, JSON.stringify(record, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    item.existing = record;
    log(`${item.id}: Google'a gönderiliyor (${item.image.length} bayt).`);
    let result;
    try {
      result = await recognize(item.image, { apiKey, feature: 'document', language: 'auto' });
    } catch (error) {
      record.status = 'failed';
      // recognizeImage yalnız sabit, anahtar ve API gövdesi içermeyen hata mesajları üretir.
      record.error = error.message;
      record.finishedAt = new Date().toISOString();
      await writeFile(jsonPath, JSON.stringify(record, null, 2) + '\n', 'utf8');
      await writeFile(join(resultsDir, 'md', `${item.id}.md`), markdown(record), 'utf8');
      await writeIndex(plan, resultsDir);
      throw new Error(`${item.id}: ${record.error} Toplu okuma durduruldu.`);
    }
    Object.assign(record, { status: 'completed', finishedAt: new Date().toISOString(), text: result.text, empty: result.empty, roundTripMs: result.roundTripMs });
    await writeFile(jsonPath, JSON.stringify(record, null, 2) + '\n', 'utf8');
    await writeFile(join(resultsDir, 'md', `${item.id}.md`), markdown(record), 'utf8');
    await writeIndex(plan, resultsDir);
    log(`${item.id}: kaydedildi, ${record.roundTripMs.toFixed(1)} ms (ağ dahil).`);
  }
  return plan;
}
