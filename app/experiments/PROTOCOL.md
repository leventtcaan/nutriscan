# OCR denemesi — ön protokol

Durum: ön denemeler. Nihai 20 etiket ölçümü veya kütüphane seçimi tamamlanmadı.
Dayanak: `docs/tasarim/07-mobil-uygulama.md` §6 ve issue #28.

## Adaylar ve ortam

- `expo-text-extractor/`: gerçek telefonda kamera/galeri; Android ML Kit, iOS Apple Vision.
- `tesseract/`: şimdilik bilgisayarda Node/WebAssembly ve Türkçe best modeli.
  İlk doğruluk karşılaştırmasında aynı fotoğraf kullanılabilir. Masaüstü süreleri
  mobil süre tablosuna eklenmez; telefon entegrasyonu ve iOS ayrıca doğrulanır.
- `google-lens/`: kullanıcının elle kopyaladığı metinle ek karşılaştırma.
  Cihaz içi OCR adayı veya doğru referans değildir; SDK/API entegrasyonu yapılmadı.
- `google-cloud-vision/`: kullanıcının açık isteğiyle eklenen ayrı bulut ön denemesi.
  Varsayılan `DOCUMENT_TEXT_DETECTION`, otomatik dil; `text` veya `tr` ayrı koşullardır.
  Gerçek istekte seçilen fotoğraf Google'a gönderilir; ana uygulamanın cihaz içi
  OCR kararı K10 ve kapsamı değiştirilmedi. Kullanıcının Monster ve Eti gofret
  gerçek API çıktıları ile ağ dahil süreleri `results/` altında kaydedildi.

Tesseract ön denemesinde varsayılan PSM 3'tür. PSM 6/11 veya farklı görüntü
hazırlama denemeleri ayrı koşullar olarak kaydedilir. Bu hazırlık denemeleri,
nihai protokolün ayarlarını belirlemek içindir; sonuçları nihai 20 etiket
deneyinin yerine geçmez. İki adayın `results/` klasöründe 8 Aralık 2026'da
kullanıcı isteğiyle kaydedilen Monster ve Eti gofret ham ön denemeleri bulunur.

## Denemeden önce kesinleştirilecekler

- Kabul edilebilir CER ve süre eşikleri: [..] ekip belirleyecek.
- Türkçe harf ve anlam değiştiren hata için eleme ölçütü: [..] ekip belirleyecek.
- Adaylar arası bağ bozma sırası: [..] ekip belirleyecek.
- iOS cihazı ve işletim sistemi: [..]. Android ön denemesi iOS doğrulamasının yerine geçmez.

Bu alanlar kesinleşmeden yapılan kurulum kontrolleri ve birkaç etiketlik ön deneme,
nihai seçim deneyi olarak raporlanmaz. Protokol nihai ölçümlerden önce sabitlenir.

## Küme ve çekim

20 gerçek ürün etiketi: en az 5 parlak ambalaj, 3 kavisli yüzey, 3 küçük punto,
2 çok dilli etiket. Gruplar örtüşebilir. Her içindekiler bloğunun referansını bir kişi
yazar, başka bir ekip üyesi ambalajla karşılaştırır. Fotoğraf, referans metni ve
ürün verisi bu kurulum değişikliğine eklenmez.

Her etiket normal ve zor (yansıma veya eğik) koşulda çekilir. Aynı cihazın aynı
fotoğrafları tüm adaylara verilir; çekim ve kırpma koşulları sonuçtan önce belirlenir.
Gerçek kullanım ön denemesinde uygulamadaki **Kamerayı aç** ile çekilen fotoğraf
onaylanınca OCR otomatik başlar. Sabit fotoğraflarla aday karşılaştırması için
**Galeriden seç** ve **Metni oku** kullanılır. Kamera görüntüsü sürekli taranmaz.
Araç kendi kırpma, döndürme, sözlük düzeltmesi veya metin normalizasyonu işlemini
uygulamaz; kamera/seçici çıktısını kullanır. Kamera çağrısında `quality: 1` ve
`allowsEditing: false` kullanılır; işletim sistemi/kamera uygulaması görüntüyü
işleyebilir. Dönen görüntü boyutları ve kamera/galeri kaynağı ekranda gösterilir.
Fotoğrafın kaynağı ve hazırlanma biçimi kayda yazılır. Uygulama kamera fotoğrafını
galeriye kaydetmez; karşılaştırma kümesinin sabit fotoğrafları ayrıca hazırlanır.

## Ölçümler

- İçindekiler bloğunda ham ve normalize karakter hata oranı (CER): Levenshtein
  ekleme + silme + değiştirme sayısının referans karakter sayısına bölümü.
- Normalize CER için Türkçe kurallı küçük harf ve boşluk birleştirme; ham metin
  ayrıca korunur. Harflerin aksanları kaldırılmaz.
- Türkçe harf karışmaları ve kayıpları (`ç/Ç, ğ/Ğ, ı/I, i/İ, ö/Ö, ş/Ş, ü/Ü`)
  ayrıca değerlendirilir. `içerebilir`, `değil`, `buğday`, `süt` gibi anlamı etkileyen
  sözcüklerin atlanması ve E-kodu değişiklikleri ayrıca kaydedilir.
- Deneme aracı fotoğraf seçildikten sonra yalnız OCR çağrısının süresini ölçer.
  Fotoğraf çekimi, seçici ve native modülü yükleme bu süreye dahil değildir.
  Bu süre tasarımdaki **çekimden metne süre** değildir; o süre nihai deneyde ayrıca
  ölçülür. İlk çağrı ve sonraki çağrılar ayrılır; ilk model indirmesi ayrıca belirtilir.
- Cihaz ve aday başına medyan, en kötü süre, boş/başarısız çıktı ve içindekiler
  bloğunu diğer ambalaj metninden ayırma durumu raporlanır. OCR sonrası API'nin
  3 saniye bütçesi OCR süresinin kabul eşiği olarak kullanılmaz.

## Kayıt ve sınırlar

Bilinen cihaz: Oppo A72, Android 11; uygulama derlemesi, paket/model sürümü,
Google Play Hizmetleri sürümü ve modelin indirilmiş olup olmadığı deneyde doğrulanır.
İlk kurulum ve model indirmesinden sonra çevrimdışı tanıma ayrıca kontrol edilir.

Cihaz içi deneme araçları sonuç dosyası yazmaz veya fotoğraf/metni sunucuya göndermez.
Cloud Vision karşılaştırması bunun dışındadır: yalnız açık `recognize` çağrısı
seçilen dosyayı Google'a gönderir. `preview`, kurulum ve testler göndermez.
Cloud Vision süresi ağ dahil API gidiş-dönüşüdür; cihaz içi OCR süresinden ayrı tutulur.
Kullanıcının paylaştığı ham ön deneme çıktıları açık isteğiyle `results/` altında
elle saklanır. Kaynakları ve eksik ölçüm alanları kayıtla birlikte belirtilir;
bunlar kaynak/lisans ve referans kontrolünden geçmiş nihai deney verisi sayılmaz.
PR birleştirilmeden önce kaynak/lisans envanteri netleştirilir. Nihai ölçümler için
referans ve protokol kontrolleri ayrıca tamamlanır.
Nihai karar kaydı `docs/arastirma/ocr-deneme.md` altında tutulur; kullanıcı onayı
olmadan issue kapatılmaz ve `PLAN.md` işaretlenmez.
