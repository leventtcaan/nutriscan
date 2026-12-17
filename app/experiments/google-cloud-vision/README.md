# Google Cloud Vision OCR ön denemesi — #28

Bu ayrı bilgisayar aracı, seçtiğiniz bir PNG/JPEG fotoğrafını Google Cloud Vision
API'ye gönderip ham metni gösterir. Lens değildir; Lens ile aynı sonucu vereceği
varsayılmaz. Ana uygulamaya, Expo APK'sına veya servise eklenmedi.
Önce bulut karşılaştırması olarak eklendi; 16 Aralık 2026'da kullanıcı tarafından
nihai OCR hizmeti olarak seçildi. Bu seçim mevcut cihaz içi OCR kararı K10'dan
ayrılır; [karar kaydı](../../../docs/arastirma/ocr-deneme.md) değişiklik önerisini
ve ölçüm sınırlarını içerir. Ana uygulama entegrasyonu #36 kapsamındadır.

**Güncel durum — 16 Aralık 2026:** 20 görselin tamamı okundu. Okunabilir kayıtlar
`results/md/`, ham metin ve ölçümler `results/json/` altında;
[durum ve süre tablosu](results/README.md) 20/20 başarılı API yanıtı içerir.
Bu sayı hatasız OCR anlamına gelmez; referans kontrolü ve CER henüz tamamlanmadı.

## Yerel kurulum

Node.js 24+ ve npm gerekir. Ek npm bağımlılığı, gcloud veya servis hesabı dosyası
gerekmez; Node'un yerleşik REST istemcisi ve API anahtarı kullanılır.

```powershell
Set-Location C:\Users\Ozan\Desktop\NutriScan\nutriscan\app\experiments\google-cloud-vision
npm ci --offline
npm run setup
npm test
```

Kurulum ve testler Google'a istek yapmaz; `results/` klasörünü mevcut kayıtları
silmeden oluşturur. Gizli anahtar, fotoğraf veya sonuç dosyası yazmaz.

## Anahtarsız önizleme

```powershell
npm run preview -- "..\resimler\resim_2.jpeg"
```

Bu komut fotoğrafı **göndermez**, API anahtarı istemez ve ücretli kullanım
oluşturmaz. Dosya adı/boyutu/özeti, kullanılacak OCR özelliği ve planlanan tek
görüntü/tek OCR birimi bilgisi gösterilir. Fotoğrafın base64 içeriği gösterilmez.
`sent: false` alanı önizleme olduğunu belirtir.

## Google Cloud tarafında gerekenler

1. Google Cloud hesabında bir proje oluşturun veya mevcut projeyi seçin.
2. Bu proje için faturalandırmayı etkinleştirin.
3. [Cloud Vision API'yi](https://console.cloud.google.com/apis/library/vision.googleapis.com) etkinleştirin.
4. [Kimlik bilgileri](https://console.cloud.google.com/apis/credentials) bölümünden
   bu projeye ait API anahtarı oluşturun. API kısıtlamasını **Cloud Vision API**
   ile sınırlandırın.

Anahtar burada, sohbette, kaynak kodda veya komut argümanında paylaşılmaz.
Araç yalnız `GOOGLE_CLOUD_VISION_API_KEY` ortam değişkenini okur. Dosyadan anahtar
yüklemez; `.env` veya servis hesabı dosyası oluşturmanız gerekmez.
Google Cloud hesabı/faturalandırma/API etkinliği yerel kurulumla kendiliğinden
oluşturulmaz; bunları hesap sahibi tamamlar.

## Anahtarı gir ve bir fotoğrafı okut

Kendi PowerShell terminalinizde aşağıdaki komutla anahtarı gizli giriş olarak
yazın/yapıştırın. Anahtar komut geçmişinde veya ekranda açık metin görünmez:

```powershell
$visionKeyInput = Read-Host "Cloud Vision API anahtarı" -AsSecureString
$env:GOOGLE_CLOUD_VISION_API_KEY = [System.Net.NetworkCredential]::new('', $visionKeyInput).Password
Remove-Variable visionKeyInput

npm run recognize -- "..\resimler\resim_2.jpeg"
```

`recognize`, seçilen fotoğrafı **Google'a gönderir** ve kullanım kotasına
sayılabilir. Varsayılan tek özellik `DOCUMENT_TEXT_DETECTION`'dır; dil otomatik
algılanır. Anahtar HTTP başlığında taşınır; URL'ye, istek gövdesine veya loglara
eklenmez. API hata gövdeleri de aynen yazdırılmaz.

Aynı anahtar aynı terminalde sonraki okumalar için geçerlidir. İşiniz bitince
yalnız bu oturumdaki değişkeni kaldırın:

```powershell
Remove-Item Env:\GOOGLE_CLOUD_VISION_API_KEY
```

## 20 görseli toplu okutma

Girdiler `app/experiments/resimler/resim_1`–`resim_20` adlı PNG/JPEG dosyalarıdır.
Dosyalar sayısal sırayla, her biri tek `DOCUMENT_TEXT_DETECTION` isteğiyle ve dil
ipucu olmadan okunur. Önizleme ağ kullanmaz:

```powershell
Set-Location C:\Users\Ozan\Desktop\NutriScan\nutriscan\app\experiments\google-cloud-vision
npm run preview:batch
```

Anahtarı gizli sorup 20 dosyayı okutmak için kendi PowerShell terminalinizde:

```powershell
& .\scripts\run-batch.ps1
```

Anahtar zaten ortamda varsa yeniden sorulmaz. Komut bitince önceki ortam değeri
geri yüklenir; anahtar dosyaya yazılmaz. Anahtar daha önce güvenli şekilde
tanımlandıysa doğrudan `npm run recognize:batch` de kullanılabilir.

İlk tam çalıştırmada 20 görüntü Google'a gönderilir ve 20 OCR birimi planlanır.
Her dosyanın ham metni `results/json/resim_N.json`, okunabilir kaydı
`results/md/resim_N.md` olur; genel tablo `results/README.md` içine yazılır. JSON'daki
`text` tam API metnidir. Model sürümü API tarafından bildirilmez. CER ve nihai
kütüphane kararı otomatik hesaplanmaz; seçimi kullanıcı yaptı. #28'in `PLAN.md`
kutusu bu PR'da tamamlanmış karar kaydı için işaretlendi.

Başarılı kayıt aynı dosya özetiyle yeniden gönderilmez. API hatasında toplu
okuma durur. Gönderimden önce `started` kaydı oluşturulduğundan, yarım kalan veya
hatalı istek sonraki çalıştırmada da otomatik tekrarlanmaz. Böyle bir durumda
ilgili JSON kaydını inceleyin; isteğin Google'a ulaşmış olabileceğini hesaba
katmadan kaydı silip tekrar göndermeyin. Değişmiş fotoğraf veya farklı ayar da
mevcut kaydın üzerine yazılmaz.

16 Aralık'taki toplu okumada 20/20 başarılı kayıt elde edildi. `resim_1` Monster,
`resim_2` Eti görselidir. Tekrar okunan bu iki görselin 8 Aralık ön kayıtları
kullanıcının isteğiyle kaldırıldı. Fotoğrafların kaynak bilgisi deney kayıtlarında tutulur.

## Tek görsel için farklı ayar

```powershell
# Aynı fotoğraf; Türkçe dil ipucuyla ayrı okuma
npm run recognize -- "..\resimler\resim_2.jpeg" --language tr

# Aynı fotoğraf; genel metin algılama özelliğiyle ayrı okuma
npm run recognize -- "..\resimler\resim_2.jpeg" --feature text
```

Her komut yeni bir okuma olabilir; araç iki özelliği birlikte istemez. Aynı
görseli tekrar işlemek de yeni kullanımdır. Dil ipucu veya farklı özellik daha
iyi sonuç verecek diye varsayılmaz; karşılaştırmada ayarlar ayrıca kaydedilir.
Türkçe/Latin metinlerde dil ipucunun zorunlu olmadığı resmî belgede belirtilir.
`document` yoğun metin için, `text` genel görüntü metni için sunulan iki ayrı
seçenektir. Sonuçları birleştirerek ham çıktı gibi göstermeyin.

Tek görsel komutu bir defada tek yerel dosya kabul eder. Toplu komut 20 dosyayı
sırayla ayrı isteklerle işler. PNG/JPEG dışı dosyalar ve URL girdileri
reddedilir. Görüntüye kırpma, ölçekleme, sözlük düzeltmesi veya normalizasyon
uygulanmaz. Base64 JSON isteği 10 MB'ı aşarsa Google'a gönderilmeden durur.
Cloud Storage alanı, sunucu veya zamanlanmış görev oluşturulmaz.

## Süre ve hata davranışı

Tek görsel komutunda ham metin standart çıktıya; özellik, görsel özeti ve **ağ dahil API gidiş-dönüş
süresi** ayrı bilgi çıktısına yazılır. Bu süre sunucunun salt OCR süresi değildir;
yerel dosya okuma ve base64 hazırlama dahil değildir. ML Kit/Tesseract cihaz içi
çağrı süreleriyle aynı ölçümmüş gibi karşılaştırılmaz.

Zaman aşımı 60 saniyedir. Hata, kota aşımı veya bağlantı kesilmesinde **otomatik
tekrar yoktur**. Yanıt alınamaması, isteğin Google'a hiç ulaşmadığını kanıtlamaz;
elle yeniden çalıştırmak ek kullanım olabilir. HTTP 400/401/403'te anahtar,
API etkinliği, kısıtlamalar ve faturalandırma; 429'da kota kontrol edilir.

Tek görsel komutu sonuç dosyası oluşturmaz. Toplu komut ise her sonucu
`results/json/` ve `results/md/` altına kaydeder. Fotoğraflar `../resimler/`
altında kalır; anahtar sonuç dosyalarına yazılmaz. 20 görselin ham çıktıları
tamamlandı ve kullanıcı bu hizmeti seçti. Referans kontrolü ve CER eksikleri
karar kaydında belirtilir; #28 için `PLAN.md` işaretlendi.

## Kontroller — 16 Aralık 2026

```powershell
npm test
npm run preview:batch
```

17 otomatik testte tek özellik/tek görüntü isteği, ham Türkçe metnin korunması,
anahtarın URL/gövde/loglara girmemesi, anahtarsız gönderimin durması, ağsız
önizleme, API/görüntü/bozuk yanıt hataları ve otomatik tekrar yapılmaması doğrulandı.
Toplu okuma testleri ayrıca 20 dosyanın sayısal sırasını, eksik/yinelenen girdiyi,
ayrı JSON/Markdown klasörlerini, başarılı kaydın yeniden gönderilmemesini ve
yarım kalmış/hatalı istekte durmayı kapsar. Testler gerçek API çağrısı yapmaz.

Mevcut 20 sonuçla önizlemede `sent: false`, `plannedOcrUnits: 0` görülmelidir.
Bu, yeni okuma gerekmediğini gösterir; önceki gerçek okumaları yok saymaz.

## Resmî kaynaklar

- [Cloud Vision OCR, özellikler ve proje kurulumu](https://docs.cloud.google.com/vision/docs/ocr)
- [images.annotate REST çağrısı](https://docs.cloud.google.com/vision/docs/reference/rest/v1/images/annotate)
- [Vision API anahtar desteği](https://docs.cloud.google.com/vision/product-search/docs/auth#using_an_api_key)
- [API anahtarının HTTP başlığıyla kullanımı](https://docs.cloud.google.com/docs/authentication/api-keys-use)
- [Dil ipuçları](https://docs.cloud.google.com/vision/docs/reference/rest/v1/ImageContext)
- [İstek boyutu sınırları](https://docs.cloud.google.com/vision/quotas)
- [Güncel fiyatlandırma ve birim tanımı](https://cloud.google.com/vision/pricing)
