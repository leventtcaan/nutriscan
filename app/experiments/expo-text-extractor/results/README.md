# Expo OCR ön deneme kayıtları

Kayıt tarihi: **8 Aralık 2026**. Bunlar kullanıcı isteğiyle elle aktarılan
ham ön deneme çıktılarıdır; nihai 20 etiket deneyi veya kütüphane seçimi değildir.

| Ürün | Kayıt | Kaynak |
|---|---|---|
| Monster Energy Pipeline Punch | [Monster](monster-pipeline-punch.md) | Kullanıcının paylaştığı iki ayrı okuma |
| Eti çikolatalı gofret | [Eti gofret](eti-chocolate-wafer.md) | Kullanıcının paylaştığı okuma |

Bilinen deneme cihazı Oppo A72 / Android 11 (kullanıcı bildirimi). Depodaki aday
expo-text-extractor 2.0.0, Android motoru ML Kit'tir. Telefonda kurulu APK/paket,
Google Play Hizmetleri ve model sürümleri kayıt anında ayrıca doğrulanmadı.
Süre, kesin çekim zamanı ve elle doğrulanmış referans paylaşılmadı; CER hesaplanmadı.

Yazım, büyük/küçük harf, miktar ve madde adları düzeltilmedi. Sohbette satır sonunu
gösteren ters eğik çizgiler dosyada gerçek satır sonlarıyla temsil edildi.
İlk kayıt sırasında fotoğraflar kopyalanmadı. Yerel görsellerin boyut ve özetleri kayıt dosyalarına
eklendi; telefonun OCR'a verdiği görüntüyle bayt düzeyinde eşitlik doğrulanmadı.

Kaynak: kullanıcının kendi testinden bu sohbette paylaştığı OCR çıktıları.
16 Aralık itibarıyla ortak görseller [resim_1](../../resimler/resim_1.png) (Monster)
ve [resim_2](../../resimler/resim_2.jpeg) (Eti) olarak bulunur. Telefonun işlediği
fotoğrafla bayt eşitliği hakkında yukarıdaki belirsizlik sürer. Bu aday ilk iki
üründeki hatalar nedeniyle 20 görsele genişletilmedi; [Cloud Vision kayıtları](../../google-cloud-vision/results/README.md)
20 görseli içerir. Referansların ikinci kişi kontrolü ve CER tamamlanmadı;
#28 için Cloud Vision seçimi kaydedildi; `PLAN.md` kutusu işaretlendi.
