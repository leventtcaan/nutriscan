# NutriScan OCR denemesi — #28

Bu, ana mobil uygulamadan ayrı bir Expo projesidir. Kamerayla çekilen veya galeriden seçilen fotoğrafı
`expo-text-extractor` ile okuyup **ham metni**, görüntü boyutlarını ve **OCR çağrısı
süresini** gösterir. Sağlık değerlendirmesi yapmaz. Fotoğraf/metin sunucuya
gönderilmez, uygulama sonuç dosyası yazmaz. Sonuçlar ekran belleğinde tutulur.

## Klasörler

- `src/`: deneme ekranı ve OCR çağrısı.
- `tests/`: gerçek etiket kullanmayan otomatik davranış testleri.
- `results/`: kullanıcı isteğiyle elle kaydedilen ham ön deneme çıktıları.
- `scripts/prepare-results.mjs`: sonuç klasörünü mevcut kayıtları silmeden oluşturur.
- `plugins/with-short-cmake-paths.cjs`: Windows'taki uzun dosya yolları için CMake ayarı.
- `../PROTOCOL.md`: adaylar için ortak ön protokol.
- `docs/arastirma/ocr-deneme.md` (depo kökünde): Cloud Vision seçimi ve deneyin ölçüm sınırları.

`npm ci` sonrası `postinstall`, `results/` klasörü eksikse oluşturur;
mevcut sonuçları silmez.
8 Aralık 2026'da Monster ve Eti gofret paylaşımları [sonuç kayıtlarına](results/README.md)
eklendi. İlk iki üründe görülen hatalar nedeniyle bu adayda 20 görsellik okumaya
devam edilmedi; alternatifler denendi. Cloud Vision ile yapılan 20 görsellik
okuma [ortak deney özetinde](../README.md) açıklanır. Bu uygulamanın iki ürünlük
ön denemesi nihai kütüphane seçimi değildir.

## Gereksinimler

- Node.js 24 veya üstü ve npm.
- Android için Android SDK, Platform-Tools ve uygun JDK; Windows'ta Android Studio.
- Gerçek telefon. Bilinen deneme cihazı Oppo A72 / Android 11. USB ile kurulumda
  hata ayıklama; elle APK kurulumunda ise Metro için bilgisayarla aynı Wi-Fi gerekir.
- İlk kurulum ve ML Kit modelinin ilk indirmesi için internet.

Bu proje **Expo Go ile OCR çalıştırmaz**. Kendi native geliştirme APK'sı gerekir.
`com.nutriscan.ocrtrial` uygulama kimliği ana NutriScan uygulamasından ayrıdır.

## Kurulum ve Android'de ilk çalıştırma

PowerShell'de bu klasöre gelin:

```powershell
Set-Location C:\Users\Ozan\Desktop\NutriScan\nutriscan\app\experiments\expo-text-extractor
npm ci
```

`ANDROID_HOME` SDK Manager'da görülen SDK yolunu göstermeli; `platform-tools`
PATH'te olmalı. `JAVA_HOME` uyumlu bir JDK'yı göstermeli. Kurulum ortamına göre bu
değişkenler ayrıca ayarlanır; kişisel yollar repoya kaydedilmez.

Telefonu USB ile bağlayıp telefondaki hata ayıklama iznini kabul edin:

```powershell
adb devices
npm run android
```

`adb devices` çıktısında telefon `device` olarak görünmelidir. `unauthorized`
görünürse telefon ekranındaki yetki penceresini kabul edin. Derleme komutu
`android/` klasörünü üretir, APK'yı yükler ve Metro'yu başlatır. Android SDK
Manager'ın seçtiği bileşenler ve derleme sürümleri eksikse önce tamamlanmalıdır.

Telefon bağlı değilken geliştirme APK'sını hazırlamak için:

```powershell
npm run build:android
```

Bu komutun npm ön adımı olan `prebuild:android`, Android projesini otomatik üretir.
Yalnız proje dosyalarını üretmek için ayrıca `npm run prebuild:android` kullanılabilir.

APK: `android/app/build/outputs/apk/debug/app-debug.apk`. Bu bir geliştirme
APK'sıdır; telefonda ekranın açılması için aşağıdaki Metro sunucusu da çalışmalıdır.
Derleme betiği Windows'ta, ortam değişkeni verilmemişse kullanıcı dizinindeki Android
SDK'yı ve Android Studio'nun JDK'sını arar. Global ortam ayarlarını değiştirmez.
Yerel config plugin, CMake nesne dosyası yollarını kısaltmak için
`CMAKE_OBJECT_PATH_MAX=250` kullanır. Böylece iç içe proje yolunun Ninja'nın
Windows dosya yolu sınırına takılması önlenir; ayar her prebuild'de yeniden uygulanır.

Daha sonra yalnız JS/TS değişiklikleri için:

```powershell
npm start
```

Native bağımlılık veya uygulama ayarı değişirse yeniden `npm run android` gerekir.
USB olmadan hazırlanmış APK telefona aktarılarak kurulabilir. Bilgisayarda `npm start`
açıkken telefonla aynı Wi-Fi ağına bağlanın; geliştirme uygulamasında Metro'nun
gösterdiği adresi açın. 0.1.0 APK'sından geçerken kamera izni için **0.1.1 APK'sını
yeniden kurmak gerekir**; yalnız Metro'yu yenilemek yeterli değildir.
Windows üzerinde iOS derlemesi yapılamaz; iOS doğrulaması ayrı cihaz/derleme
ortamında yapılacaktır. Bu kurulum iOS'ta test edildiği anlamına gelmez.

## Ekranda deneme

1. **NutriScan OCR Denemesi** uygulamasını açın.
2. **Kamerayı aç** düğmesine basıp kamera iznini verin. İzin kalıcı olarak
   kapalıysa **Kamera ayarlarını aç** düğmesinden telefon ayarlarına ulaşabilirsiniz.
3. Ürünün içindekiler bloğunu net ve yansımasız çekip fotoğrafı onaylayın.
   Arka kamera açılır; OCR onaydan sonra otomatik başlar. Kamera iptal edilirse
   önceki fotoğraf ve sonuç korunur. Mikrofon izni istenmez.
4. Ham metni ambalajla karşılaştırın. Özellikle `ç Ç ğ Ğ ı I i İ ö Ö ş Ş ü Ü`,
   `içerebilir`, `değil`, madde adları ve E-kodlarını kontrol edin.
5. Aynı fotoğrafı yeniden okumak için **Metni oku**ya basabilirsiniz.
6. Sabit fotoğraflarla karşılaştırma için **Galeriden seç** seçeneği de bulunur.
   Galeriden seçimden sonra **Metni oku** düğmesine basın; seçicide kırpma yapılmaz.
7. **Temizle** ekranın seçimini kaldırır; galerideki özgün fotoğrafı silmez.

Bu akış fotoğraf çekip okumadır; kamera açıkken sürekli video karelerinden metin
tanıma yapılmaz. Kameradan alınan fotoğraf uygulama tarafından galeriye kaydedilmez.

Gösterilen süre yalnız OCR çağrısını kapsar; fotoğraf çekimi, seçimi ve native
modülün yüklenmesi dahil değildir. İlk model indirmesi süreyi etkileyebilir.
Bu ekranda CER otomatik hesaplanmaz; elle doğrulanmış referans gereklidir.

ML Kit'in Android bağımlılığı modeli Google Play Hizmetleri üzerinden indirebilir.
İlk çağrıda boş çıktı veya hata olursa internet bağlantısını kontrol edip tekrar
deneyin. İlk ve sonraki okumaları nihai deneyde ayrı kaydedin. Model hazır olduktan
sonra uçak modunda okuma ayrıca doğrulanmalıdır; henüz doğrulanmış bir sonuç yoktur.

## Otomatik kontroller

```powershell
npm test
npm run typecheck
npx expo install --check
```

Otomatik testler gerçek OCR doğruluğunu ölçmez. Kamera izin/iptal/hata akışı,
çekimden sonra otomatik OCR, Türkçe ham metnin korunması, boş çıktı,
desteklenmeyen cihaz ve hata davranışları kontrol edilir. Kütüphane seçimi otomatik testlerden çıkarılmaz; kullanıcı 20 görsellik Cloud Vision
okuması sonrasında o hizmetle devam edilmesini seçti.

## Kapsam ve Git akışı

Bu çalışma `ozan/28-ocr-denemesi` dalındadır. Kurulum, ana uygulamanın OCR
entegrasyonu değildir (#36). Ana uygulamanın TypeScript ve Jest taramaları
`experiments/` altını dışarıda bırakır; deneme aracının kontrolleri burada çalışır.

Kullanıcı isteğiyle paylaşılan ham ön deneme çıktıları `results/` altında saklanır.
Ortak görseller `../resimler/` altındadır; insan tarafından doğrulanmış referans
metinler henüz hazırlanmadı. Fotoğraf kaynağı ve bilinen görüntü özetleri deney
kayıtlarında belirtilir. Kullanıcı Cloud Vision hizmetini seçti; karar kaydı ve
`PLAN.md` kutusu buna göre tamamlandı. Değişiklikler issue #28 için
ayrı PR'dan geçer. `main` dalına doğrudan commit veya merge yapılmaz.

## Kurulum durumu — 3 Aralık 2026

Bu bölüm ilk kurulumun tarihsel kaydıdır; kamera ve ürün denemelerinin sonraki
durumu aşağıdaki bölümlerde açıklanır. 2 Aralık'ta ağ nedeniyle ara verilen kurulum tamamlandı. Dal:
`ozan/28-ocr-denemesi`. Deneme projesinin ve ana uygulamanın bağımlılıkları kuruldu.
Deneme projesi Expo 58.1.1, expo-text-extractor 2.0.0, ImagePicker 58.0.10 ve
development client 58.0.22 kullanıyor; sürümler kendi kilit dosyasında kayıtlı.

Android SDK Platform 37, Build-Tools 37.0.0, NDK 27.1.12297006 ve CMake 3.22.1
kuruldu. Android Studio'nun JDK 21'iyle `npm run build:android` başarılı oldu.
APK yukarıdaki `android/app/build/outputs/apk/debug/app-debug.apk` yolunda;
uygulama kimliği `com.nutriscan.ocrtrial`, dört ABI içeriyor ve imzası doğrulandı.
Windows yol sınırı, yukarıda açıklanan yerel config plugin ile aşıldı.

Doğrulama:

- Deneme aracının `npm test` komutunda 6/6 test ve `npm run typecheck` geçti.
- Güncel resmî sürüm bilgisiyle `npx expo install --check` temiz.
- `npx expo export --platform android --output-dir .expo/export-check` başarılı;
  Android JavaScript/Hermes paketi üretildi.
- Android Gradle derlemesi: `BUILD SUCCESSFUL`, 520 görev.
- Ana uygulamanın TypeScript kontrolü geçti. Jest'te 302 testin 300'ü geçti;
  `ResultsScreen.test.tsx` içinde iki zamanlayıcı testi bu Windows/Node 26
  ortamında `setTimeout` / `clearTimeout is not defined` hatası veriyor.
  Aynı hatalar #28 öncesindeki Jest ayarlarıyla da tekrarlandı; ilgili ekran
  ve test dosyaları değiştirilmedi. Bu yüzden tüm ana uygulama testleri yeşil değildir.
- Python testleri 2 Aralık'ta UTF-8 ortamında 447 test (1 atlanan) ile geçti;
  bu kurulumda servis kodu değiştirilmedi.

Bu APK bir geliştirme derlemesidir; telefonda kullanırken bu klasörde `npm start`
çalıştırılmalı ve telefon bilgisayara ulaşabilmelidir. İlk kurulum kontrolü
fiziksel telefondaki OCR doğruluğunu ölçmez. Sonraki iki ürün denemesi kaydedildi;
çevrimdışı kullanım ve iOS doğrulaması ise henüz tamamlanmadı. #28 için Cloud Vision seçimi kaydedildi; `PLAN.md` kutusu işaretlendi.

## Kamera akışı — 5 Aralık 2026

0.1.1 (Android sürüm kodu 2), kamera iznini açar ve **Kamerayı aç → fotoğrafı
çek/onayla → otomatik OCR** akışını ekler. Galeri karşılaştırma seçeneği korunur.
Kamera izni reddi, iptal, hata ve otomatik OCR davranışlarını da kapsayan 14/14
test, TypeScript kontrolü ve Android JavaScript/Hermes dışa aktarımı geçti.
`npm run build:android`: `BUILD SUCCESSFUL` (6 dakika 51 saniye, 520 görev).
Üretilen APK'nın 0.1.1/sürüm kodu 2 bilgisi, kamera izni ve mikrofon izninin
bulunmadığı doğrulandı. APK imzası geçerli ve önceki 0.1.0 derlemesiyle aynı;
mevcut uygulamanın üzerine güncelleme olarak kurulabilir.
Bu kontroller fiziksel telefonda kamera/OCR doğrulamasının yerine geçmez.

## Güncel deney durumu — 16 Aralık 2026

Kullanıcı Oppo A72 / Android 11 üzerinde gerçek ürünleri okuttu; Monster ve Eti
gofret çıktıları `results/` altında bulunur. Metin kapsaması Tesseract'tan daha
iyi olsa da harf, kelime ve miktar hataları gözlendi. Bu aday iki üründe bırakıldı;
20 görsel yalnız Cloud Vision ile okundu. Çevrimdışı çalışma, iOS ve referans
metin üzerinden doğruluk ölçümü açık kalır.

## Kaynaklar

- [Paket belgesi](https://github.com/pchalupa/expo-text-extractor)
- [Expo native geliştirme derlemesi](https://docs.expo.dev/develop/development-builds/introduction/)
- [Expo ImagePicker](https://docs.expo.dev/versions/latest/sdk/imagepicker/)
- [ML Kit Android kurulumu ve model indirmesi](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)
