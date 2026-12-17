# Tesseract Türkçe ön denemesi — #28

Bilgisayardaki bir etiket fotoğrafını yerel olarak okuyup ham metni gösterir.
Tesseract.js 6.0.1, Tesseract.js-core 6.1.2 ve resmî `tessdata_best` Türkçe
(`tur`) modeli kullanılır. Paket sürümü ile OCR motor sürümü farklıdır.
Kurulu motorun bildirdiği sürüm: `5.1.0-284-g9c08`.

Tesseract.js 7.0.0'ın Node 22+ ortamında float `best` modellerle çalışırken
verdiği `DotProductSSE` hatası gerçek kurulum kontrolünde tekrarlandı.
Bu yüzden bağımlılık 6.0.1'e sabitlendi; Türkçe model değiştirilmedi.
[İlgili hata kaydı](https://github.com/naptha/tesseract.js/issues/1080).

Bu, Tesseract motorunun Node.js üzerinde çalışan WebAssembly derlemesidir.
Windows'a global program veya PATH kaydı eklenmez. Expo, Android veya iOS
entegrasyonu değildir; bilgisayardaki doğruluk ön denemesidir.

## Kurulum

Node.js 24+ ve npm gerekir. Windows kurulum betiği sistemle gelen `curl.exe`
aracını kullanır. PowerShell:

```powershell
Set-Location C:\Users\Ozan\Desktop\NutriScan\nutriscan\app\experiments\tesseract
npm ci
npm run setup
```

`npm ci` yalnız bu projenin bağımlılıklarını kurar ve `results/` klasörünü mevcut
kayıtları silmeden oluşturur. `npm run setup`, Türkçe modeli `.models/` içine indirir; dosyanın
boyutunu ve Git blob özetini resmî depodaki sabitlenmiş kayıtla doğrular.
Model zaten doğruysa tekrar indirilmez. Yavaş bağlantıda küçük parçalar
indirilir; tamamlanmış parçalar yeniden kullanılabilir. Yarım/yanlış dosyayla
OCR başlatılmaz. İlk kurulum internet ister; okuma sırasında ağ gerekmez.

## Fotoğrafı oku

```powershell
npm run recognize -- "C:\fotoğraflar\etiket.jpg"
```

Mutlak veya göreli bir **yerel dosya** verin. URL kabul edilmez. Boşluk içeren
yolları tırnak içine alın. Fotoğraf sunucuya gönderilmez. Ham metin terminale,
model bilgisi ve süreler ayrı bilgi çıktısına yazılır. Hiçbir sonuç dosyası
oluşturulmaz. Kullanıcı isteğiyle elle aktarılan ön denemeler
[results/README.md](results/README.md) altında listelenir; kurulum bunları silmez.

Varsayılan ayar: yalnız Türkçe, LSTM (`OEM 1`), otomatik sayfa bölme (`PSM 3`).
Tam fotoğrafı mevcut Expo çıktısıyla ilk karşılaştırmada bu ayarla kullanın.
İsteğe bağlı ayrı denemeler:

```powershell
npm run recognize -- "C:\fotoğraflar\etiket.jpg" --psm 6
npm run recognize -- "C:\fotoğraflar\etiket.jpg" --psm 11
```

`6`: tek metin bloğu; `11`: dağınık metin. Bu ayarların daha iyi olduğu varsayılmaz;
kullanılan ayar kayda yazılır, etiket başına en iyi sonucu seçip ortak bir ayar
gibi raporlanmaz. Nihai ölçümden önce ayarlar [ortak protokolde](../PROTOCOL.md)
sabitlenmelidir. Araç kırpma, ölçekleme veya metne sözlük düzeltmesi eklemez;
motorun kendi görüntü işleme ve dil modeli davranışı korunur.

Motor/model başlatma süresi ve yalnız `recognize` çağrısının süresi ayrı gösterilir.
Dosya okuma ve model özeti kontrolü bu sürelere dahil değildir. Bunlar bilgisayar
ölçümleridir; telefonun çekimden metne süresi veya kullanıcı bekleme süresi değildir.
Türkçe harfler, miktarlar, E-kodları ve eksik sözcükler elle doğrulanmış referansla
kontrol edilmelidir. Tek başarılı fotoğraf nihai seçim için yeterli değildir.

## Kontroller

```powershell
npm test
npm run setup
npm run recognize -- --help
```

Otomatik testler ham Türkçe metnin korunmasını, süre sınırlarını, hatada işçinin
kapatılmasını, yerel dosya şartını ve eksik/değiştirilmiş modelin reddini doğrular.
Gerçek etiket doğruluğu ölçmez. Karşılaştırma adayı telefon aracı:
[expo-text-extractor](../expo-text-extractor/README.md).

## Model ve kaynaklar

Sabitlenen model: `tesseract-ocr/tessdata_best`, commit
`9ddc24e750eec0994223a9edc3fcb434a2244f3b`, `tur.traineddata` (7.456.265 bayt).
Git blob SHA-1: `297ecddbccd5e597037d2be34043bb0a0c53f3be`.
SHA-256: `e0c3338dc17503dc7d335a507c9ae01b2b46cfd07561171e1e1ac55d85e8e438`.
Kaynak, indirme adresleri ve lisans [model.json](model.json) içinde kayıtlıdır.
Alternatif CDN aynı sabitlenmiş dosyayı sunar; bütünlük kontrolü her iki adreste
de zorunludur. Dil modeli `.models/` altında yerel kalır, repoya eklenmez.

- [Tesseract.js ve Node kullanımı — Apache-2.0](https://github.com/naptha/tesseract.js)
- [Tesseract.js API ve yerel model ayarı](https://github.com/naptha/tesseract.js/blob/master/docs/api.md)
- [Tesseract.js-core — Apache-2.0](https://github.com/naptha/tesseract.js-core)
- [Resmî Türkçe best modeli](https://github.com/tesseract-ocr/tessdata_best/blob/9ddc24e750eec0994223a9edc3fcb434a2244f3b/tur.traineddata)
- [Model deposunun lisansı — Apache-2.0](https://github.com/tesseract-ocr/tessdata_best/blob/main/LICENSE)
- [Tesseract model kümeleri ve hız/doğruluk farkı](https://tesseract-ocr.github.io/tessdoc/Data-Files.html)

## Kurulum doğrulaması — 5 Aralık 2026

- `npm ci --offline --no-audit --no-fund`: kilit dosyasından 13 paket kuruldu.
- `npm test`: 9/9 test geçti.
- `npm run setup`: yerel modelin boyutu, Git blob özeti ve SHA-256 özeti doğrulandı;
  tekrar indirme gerekmedi.
- Ağ erişimi kısıtlı ortamda sentetik bir görsel gerçek motorla okundu;
  `Şeker`, `buğday`, `süt`, `fındık` kelimelerinin çıktıda olduğu kontrol edildi.
  Geçersiz görüntü için anlaşılır hata ve başarısız çıkış kodu doğrulandı.

Sentetik kontrol gerçek ürün doğruluğu veya tüm Türkçe harflerin hatasız okunması
anlamına gelmez. Bu bölüm ilk kurulumun tarihsel kaydıdır; sonraki gerçek ürün
denemeleri aşağıdadır. #28 için Cloud Vision seçimi kaydedildi; `PLAN.md` kutusu işaretlendi.

## Ön deneme kayıtları — 8 Aralık 2026

Kullanıcının Monster ve Eti çikolatalı gofret ham çıktıları `results/` altında
kaydedildi. Monster için aynı görselde yapılan yerel PSM 3/6/11 tekrarları da
ayrı koşullar olarak korundu; paylaşılan okumaların yerine geçirilmedi.
Gofretin yerel görseli 2000 × 1500 piksel olarak doğrulandı. Bu kayıtlar referansla
doğrulanmış nihai ölçüm değildir; CER hesaplanmadı; #28 seçimi için [ortak deney özetine](../README.md) bakın.

## Güncel deney durumu — 16 Aralık 2026

İlk iki üründe metnin büyük bölümünün okunamadığı gözlendiği için bu adayda
20 görsellik okumaya devam edilmedi. Expo daha fazla metin okuyabildi; sonraki
alternatiflerden Cloud Vision daha iyi çıktılar verdiği için 20 görsellik okuma
onunla tamamlandı. Bu gözlem Tesseract'ın her fotoğrafta aynı sonucu vereceği
anlamına gelmez; referansla hesaplanmış CER yoktur. [Ortak deney özeti](../README.md).
