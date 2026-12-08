# Google Cloud Vision OCR ön denemesi — #28

Bu ayrı bilgisayar aracı, seçtiğiniz bir PNG/JPEG fotoğrafını Google Cloud Vision
API'ye gönderip ham metni gösterir. Lens değildir; Lens ile aynı sonucu vereceği
varsayılmaz. Ana uygulamaya, Expo APK'sına veya servise eklenmedi.
Kullanıcı isteğiyle eklenen bulut karşılaştırmasıdır; mevcut cihaz içi OCR kararı
K10'u değiştirmez ve nihai kütüphane seçimi anlamına gelmez.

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
npm run preview -- "C:\Users\Ozan\Pictures\OCR_Test\resim2.jpeg"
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

npm run recognize -- "C:\Users\Ozan\Pictures\OCR_Test\resim2.jpeg"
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

## Ayrı koşul olarak denenebilen seçenekler

```powershell
# Aynı fotoğraf; Türkçe dil ipucuyla ayrı okuma
npm run recognize -- "C:\Users\Ozan\Pictures\OCR_Test\resim2.jpeg" --language tr

# Aynı fotoğraf; genel metin algılama özelliğiyle ayrı okuma
npm run recognize -- "C:\Users\Ozan\Pictures\OCR_Test\resim2.jpeg" --feature text
```

Her komut yeni bir okuma olabilir; araç iki özelliği birlikte istemez. Aynı
görseli tekrar işlemek de yeni kullanımdır. Dil ipucu veya farklı özellik daha
iyi sonuç verecek diye varsayılmaz; karşılaştırmada ayarlar ayrıca kaydedilir.
Türkçe/Latin metinlerde dil ipucunun zorunlu olmadığı resmî belgede belirtilir.
`document` yoğun metin için, `text` genel görüntü metni için sunulan iki ayrı
seçenektir. Sonuçları birleştirerek ham çıktı gibi göstermeyin.

Bir defada tek yerel dosya kabul edilir. PNG/JPEG dışı dosyalar ve URL girdileri
reddedilir. Görüntüye kırpma, ölçekleme, sözlük düzeltmesi veya normalizasyon
uygulanmaz. Base64 JSON isteği 10 MB'ı aşarsa Google'a gönderilmeden durur.
Cloud Storage alanı, sunucu veya zamanlanmış görev oluşturulmaz.

## Süre ve hata davranışı

Ham metin standart çıktıya; özellik, görsel özeti ve **ağ dahil API gidiş-dönüş
süresi** ayrı bilgi çıktısına yazılır. Bu süre sunucunun salt OCR süresi değildir;
yerel dosya okuma ve base64 hazırlama dahil değildir. ML Kit/Tesseract cihaz içi
çağrı süreleriyle aynı ölçümmüş gibi karşılaştırılmaz.

Zaman aşımı 60 saniyedir. Hata, kota aşımı veya bağlantı kesilmesinde **otomatik
tekrar yoktur**. Yanıt alınamaması, isteğin Google'a hiç ulaşmadığını kanıtlamaz;
elle yeniden çalıştırmak ek kullanım olabilir. HTTP 400/401/403'te anahtar,
API etkinliği, kısıtlamalar ve faturalandırma; 429'da kota kontrol edilir.

Araç sonuç dosyası oluşturmaz. Gerçek çıktılar test sonrası kullanıcı isteğiyle
`results/` altında kayıt altına alınabilir. Kullanıcının Monster ve Eti gofret
gerçek API çıktıları [sonuç kayıtlarında](results/README.md) saklanır.
20 etiket, referans kontrolü ve nihai seçim tamamlanmadı. `PLAN.md` işaretlenmez;
commit/PR ve `main` üzerinde işlem yapılmadı.

## Kontrol durumu — 8 Aralık 2026

13 otomatik testte tek özellik/tek görüntü isteği, ham Türkçe metnin korunması,
anahtarın URL/gövde/loglara girmemesi, anahtarsız gönderimin durması, ağsız
önizleme, API/görüntü/bozuk yanıt hataları ve otomatik tekrar yapılmaması doğrulandı.
Gofret görseli için anahtarsız önizleme başarılı: 289.400 bayt, 1 planlanan OCR
birimi, `sent: false`. Gerçek Google isteği, anahtar ve etkin proje bekleniyor.
Kilit dosyasından `npm ci --offline` tekrarlandı; ana uygulamanın TypeScript
kontrolü ve UTF-8 ortamında 447 Python testi (1 atlanan) geçti. `results/` boş.

### Sonraki gerçek okumalar — 8 Aralık 2026

Kullanıcı API anahtarını kendi terminalinde kullanarak iki fotoğrafı okuttu.
Paylaşılan çıktılar ve görsel özetleri kaydedildi: gofret 2806.8 ms, Monster
4070.4 ms (ağ dahil). Anahtarı doğrulamak veya kayıt oluşturmak için ilave
istek yapılmadı. Yukarıdaki anahtar bekleme/boş klasör durumu ilk yerel kurulum
kontrolüne aittir; güncel ham kayıtlar `results/README.md` altındadır.

## Resmî kaynaklar

- [Cloud Vision OCR, özellikler ve proje kurulumu](https://docs.cloud.google.com/vision/docs/ocr)
- [images.annotate REST çağrısı](https://docs.cloud.google.com/vision/docs/reference/rest/v1/images/annotate)
- [Vision API anahtar desteği](https://docs.cloud.google.com/vision/product-search/docs/auth#using_an_api_key)
- [API anahtarının HTTP başlığıyla kullanımı](https://docs.cloud.google.com/docs/authentication/api-keys-use)
- [Dil ipuçları](https://docs.cloud.google.com/vision/docs/reference/rest/v1/ImageContext)
- [İstek boyutu sınırları](https://docs.cloud.google.com/vision/quotas)
- [Güncel fiyatlandırma ve birim tanımı](https://cloud.google.com/vision/pricing)
