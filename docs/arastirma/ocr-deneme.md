# OCR denemesi — #28 karar kaydı

## 27 Aralık 2026 — Android ML Kit yeniden ölçüm hazırlığı

**Durum: gerçek telefonda 40 ham okuma alındı ve karşılaştırıldı. Ön karar B (sınırda); insan referansının kontrolü bekleniyor.**
K10 gereği okuma telefonda yapılır, fotoğraf telefondan çıkmaz. #127 açık kalır; bu çalışma sırasında yeni Cloud Vision
çağrısı yapılmaz. Aşağıdaki tarihsel Cloud Vision seçimi bu çalışma için kabul ölçütü değildir.

İlk görev, [20 fotoğraflık insan referansının](mlkit-insan-referansi.md) Ozan tarafından OCR çıktısına bakılmadan
doldurulmasını istiyordu. Ozan'ın sonraki isteğiyle fotoğraflara doğrudan bakılarak bir model taslağı hazırlandı;
bu, bağımsız insan etiketlemesi değildir. Kayıtlı Vision/ML Kit metinleri bu taslağı doldurmak için açılmadı.
Ozan'ın “Sonra kontrol ederim” talimatıyla ilk ham okumalar insan kontrolünden önce toplandı. Bu, ilk görevdeki sıra değişikliğidir;
kaçan uyarı, sessiz kaçırma ve A/B/C kararı insan referansı kontrol edilip sabitlenmeden hesaplanmaz.
Model taslağından başlanması yöntem sınırı olarak korunur. Gıda dışı örnekler ve kısmen görünen etiketler ayrıca işaretlendi.
Ozan'ın açıklamasıyla örnek kümesinin genel OCR denemesi için de toplandığı kaydedildi: bazı fotoğraflar içindekiler yerine
başka yazılar içeriyor. **20 fotoğrafın tamamı** bütün/parçalı OCR denemesine dahildir. İçindekiler bölümünün bulunmaması,
görünen metnin okunamadığı anlamına gelmez; bölümün varlığı ve okunabilirliği taslakta ayrı alanlardır.
Genel OCR gözlemleri/süreleri ile gluten/süt uyarısı doğruluğu ayrı raporlanır. Gıda dışı görseller yalnız uyarı karşılaştırmasında
kapsam dışıdır. İlgili bölümün fotoğrafta bulunmaması tek başına OCR hatası veya kaçan uyarı sayılmaz; o fotoğraftan
gluten/süt varlığı ya da yokluğu için referans üretilemez. Bu açıklama A/B/C eşiklerini değiştirmez.
iOS okuyucusu, kurallar, sözlük, karar belgesi ve OpenAPI sözleşmesi bu ölçüm hazırlığında değiştirilmez.

### Android okuyucusu ve ölçüm aracı

`app/modules/label-ocr/android/` altına Kotlin okuyucusu eklendi. Latin modelini uygulamanın içinde taşıyan
`com.google.mlkit:text-recognition:16.0.1` sürümü [resmî Android kılavuzundan](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)
doğrulandı. Bütün/parçalı okuma, EXIF dönüşümü, normalize kelime kutuları, sıraya alınan okumaların iptali ve yalnız
uygulamanın fotoğraf önbelleğinin temizlenmesi uygulanıyor. İlk hazırlıkta varsayılan Android okuma seçeneği kapalıydı;
28 Aralık'taki kullanıcı isteğiyle aşağıda kaydedilen ana uygulama entegrasyonu yapıldı. A/B/C kararı bekliyor.

ML Kit'in [çıktı sözleşmesi](https://developers.google.com/android/reference/com/google/mlkit/vision/text/Text) tanınan metin
hiyerarşisini sunuyor; bu uygulamada ayrı algılanmış fakat okunamamış bölge alınamıyor. Ham sonuçta `unread: []` yanında
`unreadDetectionAvailable: false` tutuluyor. Aynı ham kayıt uygulamanın ayıklamasından geçtiğinde `complete` daima `false`;
iOS okuyucusunun mevcut davranışı korunuyor.

[Ölçüm yönergesi ve PowerShell komutu](../../app/experiments/mlkit/README.md) 20 fotoğrafın tamamı için yalnız bütün ve
bütün + parçalı okumaları ayrı JSON'lara, cihaz/model/sürüm bilgisi ve fotoğraf özetleriyle kaydeder. Bu araç yeni Vision
çağrısı yapmaz. EXIF yönleri için telefon testleri ve geometri/önbellek/iptal için JVM testleri eklendi;
derleme ve testlerin doğrulama durumu aşağıdadır. Cihazda test kaynağı bulunması telefon ölçümü yapıldığı anlamına gelmez.

Doğrulama (27 Aralık 2026):

- `app` içinde `npx tsc --noEmit`: geçti. Güncellenmiş dalın eksik `qrcode-generator` bağımlılığı kilit dosyasına göre kuruldu;
  paket tanımı veya kilit dosyası değiştirilmedi.
- `app` içinde `npx jest --runInBand --silent`: **43 paket, 700 test geçti**; mevcut Apple okumalarının testleri dahil.
- Android modülünün Gradle birim testleri: **11 test geçti, hata ve atlanan yok**. Windows JDK'ları arasındaki simgesel bağ
  çözümleme farkı için dosya yolu çözümleyicisi ayrıldı; gerçek Android çözümleyicisini sınayan cihaz testi de APK'ya eklendi.
- `eval/kod/parse_reading.mjs`, sentetik bir ham kayıttaki `unreadDetectionAvailable: false` için `tam: false` verdi.
  Bu bir ürün/telefon doğruluk ölçümü değildir.
- Python tam paket: **704 test; 1 başarısızlık, 2 hata, 4 atlanan**. UTF-8 ve normal geçici Git erişimiyle yalnız sorunlu
  üç test tekrarlandı; kodlama ve Git testleri geçti. `test_onay.ApplyTest.test_a_rule_the_validator_rejects_stays_a_draft`
  kaynak/bölüm/sürüm denetiminde mevcut hata olarak kaldı. Kural veya kaynak verisi değiştirilmedi.
- `app/android` içinde `./gradlew.bat :label-ocr:testDebugUnitTest :label-ocr:assembleDebugAndroidTest
  -PreactNativeArchitectures=arm64-v8a --console=plain --no-daemon --max-workers=2`: geçti.
  `label-ocr-debug-androidTest.apk` üretildi; paket kimliği `expo.modules.labelocr.test` ve 20 özgün fotoğrafın test varlıklarında
  bulunduğu doğrulandı. Bu normal uygulama APK'sı değildir. İlk derlemede telefon bağlı değildi; ardından cihazda dört test
  ve toplu kayıt testi çalıştı: **5 test geçti**. Sekiz EXIF yönü, boyut sınırı, iptal ve Android dosya yolu çözümleyicisi doğrulandı.
  Yerel derlemede JDK 21, Expo 54 şablonundaki Gradle 8.14.3 ve kurulu Build Tools 36 kullanıldı.
  Önceki üretilmiş Android projesi `.venv/android-before-mlkit/` altında korundu.
- Gerçek telefon: **OPPO CPH2067, Android 11 / API 30, arm64-v8a**; ML Kit bağımlılığı **16.0.1**.
  20 fotoğraf için bütün ve bütün + parçalı **40 ham kayıt** alındı; dosya özetleri özgün fotoğraflarla doğrulandı.
  Çevrimdışı ve kamera-sonuç denemesi: [..]
- Swift/iOS yerel derlemesi bu Windows ortamında yapılmadı; iOS okuyucu dosyaları değiştirilmedi.

### Ölçümden önce sabitlenen yöntem ve eşikler

- Aynı 20 fotoğraf gerçek Android telefonda yalnız bütün ve bütün + parçalı olarak okunur. Ham `RawReading` JSON'ları,
  telefon modeli, Android sürümü ve ML Kit sürümü kaydedilir. Parçalı yöntem: %12 örtüşen 3×2 parçalar;
  fotoğraf uzun kenarı en çok 3600, büyütülmüş parça uzun kenarı en çok 3000 piksel.
- Her iki çıktı uygulamanın `parseReading.ts` ayıklamasından (`eval/kod/parse_reading.mjs`) ve `demo_app()` + `TestClient`
  üzerinden çölyak ve laktoz intoleransı için geçirilir. `NUTRISCAN_RATE_LIMIT_PER_MINUTE=0` kullanılır ve her yanıtın
  200 olduğu denetlenir; bir istekte en fazla 10 durum gönderilir.
- Mevcut Vision metinleri yalnız karşılaştırmadır; referans yerine kullanılamaz. Her fotoğraf için beklenen, bütün,
  parçalı, Vision, kaçan uyarı, tam okundu iddiası ve süre raporlanır.
- **Kaçan uyarı:** insan tablosunda gluten ya da süt (eser miktar dahil) var; sonuç `Uygun değil` veya `Dikkat` değil.
- **Sessiz kaçırma:** uyarı kaçmış; ekran `Engel bulunmadı` diyor ya da okumanın tam olduğunu iddia ediyor.
- Yalnız insanın okuyabildiği fotoğraflar sayılır. Asıl ölçü bütün + parçalı okumadır; eşikler sonuç görüldükten sonra değiştirilmez.
- **A — Yeterli:** sessiz kaçırma 0 ve kaçan uyarı en çok dörtte bir.
- **B — Sınırda:** sessiz kaçırma 0, kaçan uyarı dörtte birden fazla ama yarıdan az.
- **C — Yetersiz:** sessiz kaçırma var ya da uyarıların yarısı veya daha fazlası kaçıyor.

ML Kit okunamayan yazı bölgelerini ayrıca bildirmiyorsa bu sınır raporlanır ve Android'de `complete` her zaman `false`
olur. Döndürme, kırpma, satır sırası veya birleştirme kod hatası bulunursa düzeltilir, 20 fotoğrafın tamamı yeniden
ölçülür ve iki ölçüm de saklanır; tek fotoğrafa göre ayar yapılmaz.

**Karar (ön): B — sınırda.** Kaçan uyarı 5/12 (%42) · Sessiz kaçırma 0 · Ortalama süre 1547 ms (bütün + parçalı).
Karar "ön"dür: referans bir model taslağıdır. Uyarı içeren yedi fotoğraf ikinci kez fotoğraftan kontrol edildi ve taslakla aynı çıktı,
ama bu da insan kontrolü değildir. Ozan'ın kontrolü sonucu değiştirirse tablo yeniden hesaplanır.

Referansa göre uyarı beklenen yedi fotoğraf; gluten için çölyak, süt için laktoz intoleransı sonucuna bakıldı:

| Fotoğraf | Beklenen uyarı | Bütün | Bütün + parçalı | Vision (yalnız karşılaştırma) |
|---|---|---|---|---|
| resim_2 | gluten, süt | ikisi de | ikisi de | ikisi de |
| resim_3 | gluten, süt | ikisi de | ikisi de | ikisi de |
| resim_9 | gluten, süt | **ikisi de kaçtı** | **ikisi de kaçtı** | ikisi de |
| resim_11 | gluten, süt | ikisi de | ikisi de | ikisi de |
| resim_14 | gluten | var | var | var |
| resim_16 | gluten, süt | **ikisi de kaçtı** | **ikisi de kaçtı** | ikisi de |
| resim_20 | süt | **kaçtı** | **kaçtı** | var |
| **Kaçan** | 12 | **5** | **5** | **0** |

- Üç fotoğrafta da neden aynı: "İçindekiler" başlığı bulunamadı. Uygulama sonuç göstermedi, yeniden çekmeyi ya da elle yazmayı önerdi.
- resim_16 (parlak, buruşuk ambalaj) taslakta "kısmen okunuyor". Sayılmazsa kaçan 3/10 olur; karar yine B'dir.
- Bu kümede parçalı okuma yalnız bütün okumadan daha fazla uyarı yakalamadı. Fotoğraflar küçüktür (en uzun kenar en çok 2000 piksel);
  telefonun kendi kamerasından gelen büyük fotoğraf için bir şey söylemez.

**Ölçümden sonra yapılan düzeltme:** resim_9'da metin iyi okunmuş, yalnız başlık "lcindeliler" çıkmış ve iki nokta düşmüştü. Ayıklama artık
başlıkta iki yanlış harfi iki nokta olmadan da kabul ediyor. Aynı ham kayıtlarla kaçan 3/12'ye iner. Bu sayı düzeltmenin görüldüğü
fotoğrafı içerdiği için **karar olarak kullanılmaz**; 20 fotoğrafın kalan 19'unda ve kayıtlı Apple okumalarının (11 test örneği, 20 geliştirme fotoğrafı) hiçbirinde çıktı değişmedi.

### İlk ham koşu — OPPO CPH2067 / Android 11

[Ham koşu ve süre tablosu](../../app/experiments/mlkit/results/oppo-cph2067-android11-20261227-01/README.md) ·
[Sayısal özet](../../app/experiments/mlkit/results/oppo-cph2067-android11-20261227-01/summary.json).

| Okuma | Kayıt | Ortalama toplam süre | Medyan | En kısa–uzun | Boş ham okuma |
|---|---:|---:|---:|---:|---:|
| Yalnız bütün | 20 | 518,55 ms | 483 ms | 231–1091 ms | 0 |
| Bütün + parçalı | 20 | 1547,05 ms | 1474 ms | 904–2521 ms | 0 |

Süreler ham kayıttaki `wholeMs + tilesMs`; çözme ve başlatma maliyetleri dahil. Bunlar kamera-sonuç süresi değildir.
Sabit sıra (önce bütün, sonra bütün + parçalı), ilk model başlatması ve tek koşu nedeniyle hız üstünlüğü iddiası yapılmaz.
40 kayıt da uygulamanın kendi ayıklamasından `eval/kod/parse_reading.mjs` ile geçirildi: 22 `label`, 18 `no_ingredients`;
hiçbiri `complete: true` üretmedi. Bu kategoriler insan referansına göre doğruluk ölçümü değildir.
Demo servisi ve Vision karşılaştırması ile kaçan/sessiz uyarı sayıları bu koşudan sonra hesaplandı (yukarıdaki karar tablosu).

Sınırlar: 20 fotoğraf, tek telefon ve tek koşu; insan referansı kontrol edilmediği için doğruluk kararı yok.
Bu kayıt alındığında uygulamaya bağlama ve Vision yolunu kaldırma adımları bekliyordu; A/B/C kararı için insan referansı gereklidir.

### 28 Aralık 2026 — ana Android uygulamasına ML Kit entegrasyonu

Kullanıcının kamerayla gerçek paket denemesinden sonra ML Kit, Android'de ana kamera ve galeri akışının varsayılan
yerel okuyucusu yapıldı. `EXPO_PUBLIC_MLKIT_TRIAL` bayrağı ve deneme rozeti kaldırıldı; kamera/galeriden alınan fotoğraf
Cloud Vision'a gönderilmez. Uygulamadaki Cloud Vision OCR ve kırpıp gönderme ekranı kaldırıldı. Yerel modül olmayan
Expo Go/uyumsuz derlemede elle yazma yolu kalır. Okuyucu `unreadDetectionAvailable: false` verdiği için uygulama
okumanın tam olduğunu söylemez; düzeltme ve yeniden çekme yolu korunur.

Kamera izin açıklaması düzeltildi; Expo introspection çıktısında ve derlenen APK'da CAMERA izni doğrulandı.
Swift okuyucusu, kurallar, servis şeması ve karar belgesi değişmedi. Bu entegrasyon insan referansıyla yapılmış
uyarı doğruluğu ölçümü değildir; A/B/C kararı, kaçan uyarı sayısı ve sessiz kaçırma sayısı henüz yok.

Ana uygulamanın ARM64 debug APK'sı **225 Gradle göreviyle başarıyla derlendi ve OPPO CPH2067'ye kuruldu**. Uygulama
açılış isteği verildi; telefon kilitli olduğundan kamera-sonuç e2e adımı ve yeni ekrandaki açılış gözlemi bekliyor.
TSC ve **42 paket / 696 uygulama testi** geçti. Metro ve mevcut demo analiz servisi USB yönlendirmesiyle çalışır;
servis sağlık kontrolü HTTP 200'dü. Fotoğraf cihazda okunur, analize yalnız metin ve seçilen durumlar gider.
[Kurulum ve adımlar](../../app/README.md).

### 28 Aralık 2026 — PR öncesi Cloud Vision temizliği

`ozan/36-mlkit-olcum`, #127'nin dalından açıldığı için kamera akışı ML Kit'e geçtikten sonra bulut servisinin
ekleri dalda kalmıştı. Kullanıcının onayıyla `POST /v1/ocr`, Cloud Vision istemcisi, anahtar/ağ ayarları, OCR API
modelleri, OpenAPI ekleri, üretilmiş mobil tipleri, eski kırpma metinleri ve bulut testleri kaldırıldı. Servis dosyaları,
bağımlılık tanımı ve API sözleşmesi GitHub'dan alınan `main` sürümüne döndürüldü. Fotoğraf temizliği iki platformda
da yerel modülün `forgetPhoto` yöntemini kullanır; Android'de Camera/ImagePicker dışındaki dosyaları silmez.

Dal, kontrol edilen `origin/main` (`e5f8efe`) sürümünü zaten içeriyor; ayrıca merge gerekmiyor. #127 açık ve
birleştirilmemiş olarak bırakıldı. Hazırlanacak ML Kit PR'ı `main`'i hedefleyip #127'nin yerine geçtiğini açıklamalı;
bu temizlik #36'nın kabul edildiği veya insan referansının tamamlandığı anlamına gelmez. Tarihsel Vision deney
kayıtları karşılaştırma için korunur; çalışan uygulamada/serviste bulut OCR yolu bulunmaz.

Regresyon testi, eski bulut ortam ayarları verilse bile API şemasında `/v1/ocr` olmadığını, fotoğraf isteğinin
404 döndüğünü ve metin analizinin 200 döndüğünü doğrular. Test temizlikten önce başarısız, sonra başarılı oldu.

Doğrulama: TSC ve **42 paket / 696 uygulama testi** geçti. Python tam pakette **698 test, 2 hata, 4 atlanan**:
önceki `test_onay.ApplyTest.test_a_rule_the_validator_rejects_stays_a_draft` hatası sürüyor. Diğer hata, geçici Git
deposu kuran `test_onay.AuthorTest` içinde eksik `GIT_CONFIG_VALUE_0` ortam ayarıydı; yalnız bu test sürecinde
`GIT_CONFIG_COUNT=0` verilerek yeniden çalıştırıldığında geçti. Kural onayı kodu ve testi `main` ile aynı;
bu temizliğin dışında bırakıldı. `git diff --check` geçti. Servis ve OpenAPI/API tiplerinin `origin/main` ile farkı yok.

> **Güncelleme, 27 Aralık 2026:** iPhone'da Apple Vision ilk kez denendi ve demo için o seçildi (Ö-19). Fotoğraf telefonda kalır,
> K10'daki "cihazda okuma" kararı değişmez. Aşağıdaki Cloud Vision kaydı deney geçmişi olarak durur.
>
> - **Deneme:** aynı 20 fotoğraf, Mac'te Apple Vision (`VNRecognizeTextRequest`, `accurate`, `tr-TR` + `en-US`). Telefonla aynı
>   çerçevedir ama telefonda ölçüm ayrıca yapılmalıdır.
> - **Google metniyle ortak kelime** (4+ harf): 20 fotoğrafın 12'sinde %80 ve üstü. Google da doğru kabul edilemez; bu sayı doğruluk değildir.
> - **Süre:** 493–1246 ms.
> - **En önemli hata:** `resim_2`'de (uzun, parlak gofret ambalajı) bütün fotoğraf okunduğunda "Eser miktarda … içerebilir" satırı
>   **sessizce atlandı**. Ayar değişikliği ve iki kat büyütme düzeltmedi. Fotoğraf 3×2 örtüşen parçaya bölününce satır okundu.
> - **Sonuç:** iki geçişli okuma (bütün + parçalar). Yazı bulunup okunamayan bölge kalırsa kullanıcı uyarılır ve olumlu sonuç gösterilmez.
> - **Düzeltme, aynı gün:** iOS 18'in Apple Vision okuyucusu **Türkçe desteklemiyor** (18.1 simülatöründe `supportedRecognitionLanguages`
>   ile görüldü; 18.6 telefonda henüz bakılmadı). Yukarıdaki süre ve ortak kelime sayıları macOS 26'dandır, telefona taşınamaz.
>   Farkın sonuca etkisi: [okuma-karsilastirma.md](okuma-karsilastirma.md).
> - **Sınır:** elle yazılmış referans yok, harf hata oranı ölçülmedi. Android'de henüz karşılığı yok.

**Karar — 16 Aralık 2026:** Ozan'ın seçimiyle kullanılacak OCR hizmeti
**Google Cloud Vision API**, özellik **DOCUMENT_TEXT_DETECTION**, dil **auto**
(dil ipucu yok) olarak belirlendi. #28'in çıktısı bu seçim ve deney kayıtlarıdır;
ana mobil uygulama entegrasyonu #36 kapsamındadır.

## Gerekçe ve adaylar

| Aday | Yapılan deneme | Gözlem / karar |
|---|---|---|
| expo-text-extractor 2.0.0 | Oppo A72 / Android 11 üzerinde kamera ve galeri kullanan ayrı Expo uygulaması; Monster ve Eti gofret | Metnin çoğunu okudu; Türkçe harf, kelime ve miktar hataları nedeniyle seçilmedi. İki üründe bırakıldı. |
| Tesseract.js 6.0.1 / core 6.1.2, tessdata_best tur | Bilgisayarda aynı iki görsel; varsayılan OEM 1 / PSM 3, Monster için ayrı PSM 6/11 tekrarları | Metnin büyük bölümünü kaçırdığı gözlendi; seçilmedi. Telefona eklenmedi. |
| Google Lens | Eti gofret için bir manuel karşılaştırma | Daha iyi görünen çıktı Cloud Vision denemesine yöneltti; Lens SDK/API entegrasyonu veya 20 görsellik Lens testi yapılmadı. |
| Google Cloud Vision REST v1 | 20 görsel; her görsele bir DOCUMENT_TEXT_DETECTION isteği, otomatik dil | İlk karşılaştırmalarda daha bütünlüklü metin verdi; kusursuz olmamasına rağmen kullanıcı tarafından nihai OCR hizmeti olarak seçildi. |

Bu seçim, kullanıcı gözlemlerine ve toplanan ham çıktılara dayanan bir ürün
kararıdır. Adayların hepsi aynı 20 görselde denenmedi. Elle yazılmış ve ikinci
kişi tarafından kontrol edilmiş referanslar, CER, Türkçe harf hata sayıları veya
önceden sabitlenmiş sayısal kabul eşikleri bulunmadığından istatistiksel doğruluk
üstünlüğü ya da hatasız Türkçe okuma iddiası yapılmaz.

## Cloud Vision sonuçları

- Okuma tarihi: 16 Aralık 2026; dosya bazında UTC zamanları JSON kayıtlarında.
- Girdi: kullanıcının sağladığı `app/experiments/resimler/resim_1`–`resim_20`
  adlı PNG/JPEG fotoğrafları. `resim_1` Monster, `resim_2` Eti görselidir.
- Başarılı API yanıtı: **20/20**. Boş metin: **0/20**.
- Ağ dahil tekil API süreleri: medyan **474.0 ms**, en kısa **362.2 ms**,
  en uzun **1043.9 ms**. Bunlar telefonun çekimden metne veya saf motor süreleri değildir.
- Görüntü kırpma/ölçekleme, sözlük düzeltmesi ve metin normalizasyonu uygulanmadı.
- Ham metin, görüntü SHA-256 özeti, dosya boyutu, ayarlar ve süreler JSON'da;
  okunabilir sunum Markdown'da tutulur. API anahtarı kaydedilmez.
- Cloud Vision model sürümü API tarafından bildirilmedi. Bir SDK paketi
  kullanılmıyor; Node.js yerleşik istemcisiyle REST v1 çağrılıyor.

[Sonuç tablosu](../../app/experiments/google-cloud-vision/results/README.md) ·
[JSON kayıtları](../../app/experiments/google-cloud-vision/results/json/) ·
[Markdown kayıtları](../../app/experiments/google-cloud-vision/results/md/).
8 Aralık'taki iki Cloud Vision ön çıktısı, aynı görseller yeniden okunduğu için
kullanıcı isteğiyle kaldırıldı; güncel 20 kayıt korunur.

## Bilinen sınırlar ve #36'ya aktarılanlar

- Cloud Vision cihaz içi çalışmaz: internet ister ve fotoğraf Google'a gönderilir.
  Bu nedenle seçimin mevcut K10 ve mobil tasarımın cihaz içi OCR varsayımından
  ayrıldığı açıkça kaydedilir; uygulamanın mevcut davranışı bu PR ile değişmez.
- Servis kullanımı kotaya/maliyete tabidir. Yerel deney anahtarı mobil uygulamaya
  gömülmez; üretim kimlik doğrulaması, ağ/gizlilik akışı ve sağlayıcı koşulları
  entegrasyonda netleştirilmelidir. Bu deney üretim mimarisini kurmaz.
- Türkçe karakterler, kelimeler, miktarlar ve E-kodlarında hata veya eksik metin
  hâlâ mümkündür. Kullanıcının OCR metnini kontrol/düzeltme ve elle giriş akışı korunur.
- iOS uygulama testi, çevrimdışı cihaz içi OCR doğrulaması ve aynı koşullarda
  tekrarlı telefon performansı ölçümü yapılmadı. Cloud Vision çevrimdışı çözüm değildir.
- Referans/CER ve ambalaj türlerine göre hata analizi ölçülmemiştir; bu eksikler
  kararın sınırıdır, tamamlanmış ölçüm gibi gösterilmez.

### Mimari karar belgesine değişiklik önerisi (3 cümle)

K10'daki cihaz içi OCR varsayımının, #28'de seçilen Google Cloud Vision API ile
bulut OCR olarak güncellenmesi önerilir. Fotoğrafın Google'a gönderilmesi,
internet gereksinimi ve anahtarın uygulamaya gömülmemesi #36'nın gizlilik ve
entegrasyon tasarımına yansıtılmalıdır. Ürün/sağlık profili için mevcut saklamama
kuralı korunmalı, hizmetin veri işleme koşulları entegrasyondan önce doğrulanmalıdır.

## Diğer kayıtlar ve dayanak

[Deney özeti](../../app/experiments/README.md) ·
[Ön protokol ve ölçüm sınırları](../../app/experiments/PROTOCOL.md) ·
[Expo / ML Kit çıktıları](../../app/experiments/expo-text-extractor/results/README.md) ·
[Tesseract çıktıları](../../app/experiments/tesseract/results/README.md) ·
[Google Lens manuel çıktısı](../../app/experiments/google-lens/results/eti-chocolate-wafer.md).

Dayanak: [issue #28](https://github.com/leventtcaan/nutriscan/issues/28),
[mevcut K10](../mimari-karar-belgesi.md), [mobil tasarım §6](../tasarim/07-mobil-uygulama.md#6-ocr-yaklaşımı).
Bu kayıt #28'in seçimini kapatır; ana uygulamanın OCR entegrasyonunu tamamlamaz.
