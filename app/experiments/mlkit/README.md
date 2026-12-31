# Android ML Kit ölçümü — #36

**Durum:** Android okuyucusu ve ölçüm APK'sı hazır; OPPO CPH2067 / Android 11'de 40 ham kayıt alındı.
İnsan referansı ve uyarı doğruluğu karşılaştırması bekleniyor; A/B/C kararı yok.
ML Kit ana Android kamera ve galeri akışına bağlandı; uygulama derlemesi ve yerel modül gerekir.
Elle yazma yolu korunur. ML Kit bu araçta fotoğrafları yalnız cihazda okur; Vision servisine istek göndermez.

## Yöntem

- Yerel modül: `app/modules/label-ocr/android/`. Model uygulamayla gelir:
  `com.google.mlkit:text-recognition:16.0.1`, Latin. Sürüm ve modelin paketlenmesi
  [Google'ın resmî Android kılavuzundan](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)
  27 Aralık 2026'da doğrulandı.
- EXIF'e göre düzeltilmiş fotoğrafta önce bütün, sonra uzun kenar boyunca üç, kısa kenar boyunca iki parça okunur.
  Örtüşme %12; fotoğraf uzun kenarı en çok 3600, büyütülmüş parça uzun kenarı en çok 3000 pikseldir.
  Parçalar en çok iki kat büyütülür. Her seferinde yalnız tek parça bellektedir.
- API 28 ve üstünde `ImageDecoder` boyutlandırarak çözer ve EXIF dönüşümünü uygular. API 23–27 yedeği önce
  `BitmapFactory` ile iki kuvveti kadar örnekler, sonra EXIF dönüşümünü uygular; bu yedek 3600'ün altında daha küçük
  bir görüntü üretebilir. Bildirilen `width`/`height` özgün, dik fotoğrafın boyutudur; kutular onun 0–1 oranlarıdır.
- ML Kit satırları blok blok verir; üstündeki satırdan sonra gelen satır yukarı alınır (`inReadingOrder`). 27 Aralık kayıtları bu
  düzeltmeden öncedir: 20 fotoğrafın 10'unda sıra değişir, uyarı sonucu değişmez.
- Parça kenarında kesilen kelimeler alınmaz. Bütün okumadaki veya önce eklenmiş kelimelerin konumlarıyla örtüşen
  kelimeler tekrarlanmaz. Yazım düzeltmesi, etikete göre özel ayar veya yeni kelime üretimi yapılmaz.
- ML Kit'in [metin çıktısı](https://developers.google.com/android/reference/com/google/mlkit/vision/text/Text)
  tanınan blok/satır/kelimeleri verir. Bu uygulamada ayrı “algılandı ama okunamadı” bölgesi elde edilemiyor.
  Bu nedenle `unread: []` yanında **`unreadDetectionAvailable: false`** kaydedilir;
  uygulamanın `parseReading` fonksiyonu bu okumalar için **daima `complete: false`** üretir.
  Bu bilgi Apple okuyucusunun davranışını değiştirmez.
- 20 fotoğrafın **tamamı**, içindekiler bölümü olmasa ve gıda olmasa da OCR denemesindedir. `no_ingredients`, görünen
  metnin okunamadığı anlamına gelmez. Genel OCR gözlemleri/süreleri ile gluten/süt uyarısı doğruluğu ayrı raporlanır.

## Hazırlık ve testler

Ana uygulamanın bağımlılıkları kurulu olmalı; Expo 54'ün ürettiği Android projesi kullanılır. JDK ve Android SDK
`JAVA_HOME` ve `ANDROID_HOME` ile bulunabilir olmalı. Eski bir Expo sürümünün ürettiği `app/android` varsa, değişikliklerini
koruyup mevcut Expo sürümüne göre yeniden üretin (`app` içinde `npx expo prebuild --platform android --no-install`).
Expo 54'ün yerel `template.tgz` dosyasında Gradle sürümü 8.14.3'tür.

`app/android` içinde:

```powershell
./gradlew.bat :label-ocr:testDebugUnitTest :label-ocr:assembleDebugAndroidTest --console=plain
```

JVM testleri: parça örtüşmesi/kapsamı, kutuların fotoğrafa taşınması, kesilen kelimeyi eleme, tekrarları eleme,
uyarı parçalarını birleştirme ve önbellek dışındaki dosyayı koruma.
Telefon testleri: sekiz EXIF yönü (aynalama dahil), özgün boyutlar ve çözme sınırı, başlamadan iptal.
Telefon testlerinin kaynak kodu bulunması, bu testlerin cihazda geçtiği anlamına gelmez.

27 Aralık 2026 doğrulaması: Gradle birim testlerinin 11'i geçti; ARM64 hedefiyle ölçüm APK'sı derlendi ve APK'daki
20 fotoğraf ile paket kimliği denetlendi. Ana uygulamada TypeScript kontrolü ve 700 Jest testi geçti.
Ardından OPPO CPH2067 / Android 11'de EXIF, boyut, iptal ve dosya temizliği testleri ile toplu kayıt testi çalıştırıldı:
**5 test geçti**. [İlk ham koşu](results/oppo-cph2067-android11-20261227-01/README.md) saklanıyor.
Yerel derlemenin ayrıntıları ve Python paketindeki mevcut kural onayı testi hatası
[araştırma kaydında](../../../docs/arastirma/ocr-deneme.md) yazılıdır.

## Gerçek telefonda ham kayıt toplama

Doğruluk karşılaştırmasından önce [referans taslağı](../../../docs/arastirma/mlkit-insan-referansi.md) insan tarafından
kontrol edilip commit'lenir. İlk görev insan kontrolünü ham okumadan da önce istiyordu; Ozan'ın “Sonra kontrol ederim”
talimatıyla ilk koşuda yalnız ham kayıt toplandı. Bu sıra değişikliği ve model taslağından başlanması raporda korunur.
Bu komut referans cevaplarını okumaz ve doğruluk puanı hesaplamaz.

USB hata ayıklaması açık, bilgisayara izin vermiş gerçek Android telefon bağlıyken depo kökünde:

```powershell
./app/experiments/mlkit/scripts/measure.ps1 -RunId telefon-ilk-kosu
```

Birden fazla cihaz varsa `-Serial <adb-cihaz-kimliği>`, adb başka yerdeyse `-Adb <adb.exe-yolu>` verilir.
APK önceden derlenmişse `-SkipBuild` kullanılabilir. Her tekrar için yeni `RunId` gerekir;
eski sonuçlar üzerine yazılmaz. Komut yalnız modülün test APK'sını kurar, normal uygulamayı açmaz.
Derleme telefonun bildirdiği işlemci mimarisi için yapılır; `-SkipBuild` ile verilen APK'nın o telefonla uyumlu olması gerekir.

Ölçümde aynı fotoğraf iki kez okunur: yalnız bütün ve bütün + parçalı. İlk model başlatma maliyeti ilk okumaya dahil
olabilir; tek koşu ve sabit okuma sırası bu karşılaştırmanın sınırlarıdır. Metinler ham bırakılır.
Fotoğraflar yalnız ölçüm APK'sının test varlıklarıdır; ana uygulamaya paketlenmezler.

`results/<RunId>/` altında:

- `device.json`: üretici/model, Android sürümü/API, derleme bilgisi, ML Kit bağımlılık sürümü ve yöntem ayarları.
- `resim_1_whole.json` … `resim_20_whole.json`: yalnız bütün okuma.
- `resim_1_tiled.json` … `resim_20_tiled.json`: bütün + parçalı okuma.
- `complete.json`: 40 okumanın tamamlandığı işareti. Bu dosya olmadan koşu tamamlanmış sayılmaz.

Her ham kayıtta `RawReading` alanları, dosya adı, okuma biçimi ve fotoğraf SHA-256 özeti bulunur. Komut özetleri
depodaki özgün fotoğraflarla doğrular. Yarım kalan koşu tamamlanmış veya “fark yok” diye raporlanmaz.

Sonraki adım: ham kayıtları `eval/kod/parse_reading.mjs` üzerinden uygulamanın ayıklamasına, sonra
`demo_app()` + `TestClient` üzerinden çölyak ve laktoz intoleransı değerlendirmesine vermek.
`NUTRISCAN_RATE_LIMIT_PER_MINUTE=0` kullanılacak, her yanıtın 200 olduğu denetlenecek.
Mevcut Vision kayıtları yalnız karşılaştırma sütununda kalacak.
[Önceden konmuş A/B/C eşikleri](../../../docs/arastirma/ocr-deneme.md) değişmez; karar verilmeden ürün akışı açılmaz.
