# OCR denemesi — #28 karar kaydı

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
