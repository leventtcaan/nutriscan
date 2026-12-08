# OCR denemesi — #28 karar kaydı taslağı

**Durum: ön denemeler kaydedildi / nihai deney öncesi (8 Aralık 2026).** Android geliştirme
APK'sı üretildi. Bu dosya nihai 20 etiket ölçümü veya kütüphane seçim kararı içermez.
`expo-text-extractor` ilk deneme adayıdır. Türkçe Tesseract karşılaştırması için
ayrı bilgisayar denemesi `app/experiments/tesseract/` altında hazır;
Tesseract henüz telefona eklenmedi. Nihai 20 etiket deneyi ve seçim tamamlanmadı.

| Alan | Kayıt |
|---|---|
| Deneme tarihi | [..] |
| Android cihaz | Oppo A72, Android 11 (kullanıcı bildirimi; deneyde doğrulanacak) |
| iOS cihaz / işletim sistemi | [..] |
| Aday ve kullanılan paket sürümü | expo-text-extractor 2.0.0; bilgisayar adayı Tesseract.js 6.0.1 / core 6.1.2. Ayrı kilit dosyalarında kayıtlı |
| Motor / model sürümü | Expo: Android ML Kit / iOS Apple Vision, model ayrıntıları [..]. Bilgisayar: Tesseract 5.1.0-284-g9c08 (WebAssembly), Türkçe tessdata_best; model kaydı `app/experiments/tesseract/model.json` |
| Paket lisansı | Expo paketi MIT — [paketin kaydı](https://github.com/pchalupa/expo-text-extractor/blob/main/package.json); Tesseract.js/core ve Türkçe model Apache-2.0, kaynaklar adayın README'sinde. Platform motor şartları ayrıca kaydedilecek |
| Model indirmesi / çevrimdışı çalışma | [..] |
| Kabul eşiği / bağ bozma sırası | [..] ekip kararı, nihai ölçümden önce |
| Sonuçlar | Monster ve Eti gofret ham ön denemeleri iki adayın `results/` klasörlerinde; referans/CER ve nihai ölçüm kaydı yok |
| Kütüphane kararı / gerekçe | [..] deney sonrası |
| Başarısız etiket türleri / sınırlar | [..] deney sonrası |
| Geri dönüş | OCR yetersizse elle metin girişi; ana uygulama entegrasyonu #36 |

Deneme araçları: `app/experiments/README.md`; ortak ön protokol:
`app/experiments/PROTOCOL.md`. Türkçe harf hataları ve anlam değiştiren
kayıplar toplam CER'den ayrı raporlanacak. Android ön denemesi tek başına iOS
doğrulaması değildir.

Ham kayıtlar: [Expo / ML Kit](../../app/experiments/expo-text-extractor/results/README.md),
[Tesseract](../../app/experiments/tesseract/results/README.md). Girdi görselleri
repoya kopyalanmadı; yerel dosyaların boyut ve SHA-256 özetleri kaydedildi.
Kaynak/lisans envanteri ve referans kontrolü PR birleştirilmeden önce netleştirilecek.

Ek manuel karşılaştırma: kullanıcının [Google Lens gofret çıktısı](../../app/experiments/google-lens/results/eti-chocolate-wafer.md).
Bu kayıt cihaz içi aday veya doğru referans sayılmaz; Lens entegrasyonu yapılmadı.

Kullanıcı isteğiyle eklenen [Cloud Vision bilgisayar denemesi](../../app/experiments/google-cloud-vision/README.md)
ayrı bulut karşılaştırmasıdır. Önizleme/testler yerel çalışır; gerçek `recognize`
çağrısı fotoğrafı Google'a gönderir. Kullanıcı iki gerçek okuma paylaştı:
[gofret](../../app/experiments/google-cloud-vision/results/eti-chocolate-wafer.md)
2806.8 ms, [Monster](../../app/experiments/google-cloud-vision/results/monster-pipeline-punch.md)
4070.4 ms (ağ dahil). Ham metinler korunuyor; CER ve nihai seçim tamamlanmadı.
Bu ön deneme ana uygulamayı veya K10 kararını değiştirmez.

Dayanak: [mobil tasarım §6](../tasarim/07-mobil-uygulama.md#6-ocr-yaklaşımı),
[issue #28](https://github.com/leventtcaan/nutriscan/issues/28).
