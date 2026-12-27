# Android OCR — görsel inceleme taslağı

Hazırlanma tarihi: 27 Aralık 2026 · Hazırlayan: model (fotoğrafların görsel incelemesi)
İnsan kontrolü: **bekliyor** · Kontrol eden: [..] · Kontrol tarihi: [..]

**Durum: 20 fotoğraf için taslak; doğrulanmış insan referansı değildir.**
Ozan'ın “benim yerime kendin doldurmayı dener misin?” isteği üzerine mevcut fotoğraflar doğrudan incelenerek dolduruldu.
Bu taslak için kayıtlı Vision/ML Kit metinleri açılmadı ve yeni OCR çağrısı yapılmadı.
Model incelemesi, ilk görevde istenen OCR çıktılarından bağımsız insan etiketlemesinin yerini tutmaz.
Ozan her kaydı fotoğrafla kontrol edip düzeltmeden ve referans commit'i oluşmadan doğruluk karşılaştırması,
kaçırma sayıları ve A/B/C kararı hesaplanmaz. Ozan'ın “Sonra kontrol ederim” talimatıyla 27 Aralık'ta yalnız ham okumalar
insan kontrolünden önce toplandı; referans kontrolü hâlâ bekliyor. Cevaplar OCR kayıtlarından üretilmemelidir.
İnsan kontrolüyle kabul edilse bile model taslağından başlandığı yöntem raporunda belirtilmelidir.

Fotoğraf bağlantısını açıp aşağıdaki alanları karşılaştır. Yanlış gördüğün cevapları düzelt;
kontrol ettiğin kayıtta “İnsan kontrolü: bekliyor” alanını kendi adın ve tarihle değiştir.

- **OCR denemesine dahil mi?** Bütün 20 fotoğraf için `evet`. İçindekiler bölümü bulunması genel metin okuma denemesinin koşulu değildir.
- **Fotoğrafta içindekiler bölümü var mı?** `evet` / `kısmen` / `hayır`.
- **İçindekiler okunuyor mu?** `evet` / `kısmen` / `hayır`; bölüm bulunmuyorsa `değerlendirilmez (bölüm yok)`.
  Bölümün fotoğrafta bulunmaması, görünen yazının okunamaması veya OCR hatası anlamına gelmez.
  Açıkça okunan gluten/süt dayanağı ayrıca yazılır.
- **Gluten kaynağı** ve **süt**: `içeriyor` / `eser miktar uyarısı` / `yok` / `okunmuyor`.
  İlgili bölüm fotoğrafta yoksa `belirlenemiyor (ilgili bölüm yok)` kullanılır.
  Gıda olmayan fotoğraflarda `kapsam dışı`, yalnız gluten/süt uyarısı karşılaştırmasını belirtir; genel OCR denemesine dahildirler.
- **Dayanak**: fotoğrafta okunan kelimeler veya neden değerlendirilemediği.
- `yok`, yalnız görünen içindekiler beyanında ilgili ifadenin bulunmamasıdır; ürünün glutensiz/sütsüz olduğuna
  veya tüketim uygunluğuna dair karar değildir. Kadraj dışındaki bir uyarının yokluğu varsayılmaz.
- Hem içerik hem eser miktar ifadesi varsa ikisi de dayanak/not alanına yazılır.
- Ozan'ın açıklaması: fotoğraflar genel OCR denemesi için de toplandı; bazıları içindekiler yerine başka yazılar içerir.
  Tüm fotoğrafların görünen metni bütün/parçalı okunur ve süreleri kaydedilir. Gluten/süt uyarısı doğruluğu ayrıca raporlanır.
  İçindekiler bulunmayan fotoğraf, sırf bu nedenle OCR başarısızlığı veya kaçan uyarı sayılmaz.
  Gıda dışı fotoğraflara gıda sağlık sonucu atanmaz; bunlar gluten/süt yokluk örneği sayılmaz.
- `[..]`, henüz verilmemiş insan doğrulama bilgisidir.

## [resim_1 — fotoğrafı aç](../../app/experiments/resimler/resim_1.png)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: yok
- Gluten dayanağı (etiketteki kelimeler): Görünen içindekiler listesinde gluten veya buğday, arpa, çavdar adı görülmedi.
- Süt: yok
- Süt dayanağı (etiketteki kelimeler): Görünen içindekiler listesinde süt veya süt ürünü adı görülmedi.
- Not: Liste baştan sona kadrajda. Bu kayıt yalnız fotoğraftaki beyanı anlatır; glutensiz/sütsüz ürün iddiası değildir.
- İnsan kontrolü: bekliyor

## [resim_2 — fotoğrafı aç](../../app/experiments/resimler/resim_2.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: kısmen
- İçindekiler okunuyor mu?: kısmen
- Gluten kaynağı: içeriyor
- Gluten dayanağı (etiketteki kelimeler): “Buğday Unu (Gluten)”
- Süt: içeriyor
- Süt dayanağı (etiketteki kelimeler): “Yağsız Süt Tozu”; “Peynir Altı Suyu Tozu (Süt Ürünü)”
- Not: Buğday ve süt dayanakları açıkça okunuyor. Uzun etiketin uçları kıvrılıyor; sağ uçtaki bazı kelimeler kısmen kesiliyor. Tam okunabilirlik için insan kontrolü gerekli. Görünen eser miktar satırında başka alerjenler var.
- İnsan kontrolü: bekliyor

## [resim_3 — fotoğrafı aç](../../app/experiments/resimler/resim_3.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: içeriyor
- Gluten dayanağı (etiketteki kelimeler): “Buğday Unu (Gluten)”
- Süt: içeriyor
- Süt dayanağı (etiketteki kelimeler): “Yağsız Süt Tozu”; “Peynir Altı Suyu Tozu (Süt Ürünü)”
- Not: Türkçe içindekiler ve eser miktar uyarısı kadrajda. Eser miktar satırında Antep fıstığı, badem, fındık, soya ürünü ve susam yazıyor; gluten/süt kaydı doğrudan içerikten.
- İnsan kontrolü: bekliyor

## [resim_4 — fotoğrafı aç](../../app/experiments/resimler/resim_4.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: kısmen
- İçindekiler okunuyor mu?: kısmen
- Gluten kaynağı: okunmuyor
- Gluten dayanağı (etiketteki kelimeler): İçindekiler satırının tamamı görünmüyor.
- Süt: okunmuyor
- Süt dayanağı (etiketteki kelimeler): İçindekiler satırının tamamı görünmüyor.
- Not: Sol taraftaki liste başlangıcı kadraj dışında/kıvrımda; ortada parlama var. Görünen karamel ve fosforik asit kelimelerinden gluten/süt yokluğu çıkarılmadı.
- İnsan kontrolü: bekliyor

## [resim_5 — fotoğrafı aç](../../app/experiments/resimler/resim_5.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: yok
- Gluten dayanağı (etiketteki kelimeler): Görünen içindekiler listesinde gluten kaynağı adı görülmedi.
- Süt: yok
- Süt dayanağı (etiketteki kelimeler): Görünen içindekiler listesinde süt veya süt ürünü adı görülmedi.
- Not: Türkçe ilk satırda parlama var; aynı fotoğraftaki İngilizce liste de okunarak kontrol edildi. “Beef Gelatine” yazıyor; süt olarak sayılmadı. Yokluk yalnız görünen beyanla sınırlı.
- İnsan kontrolü: bekliyor

## [resim_6 — fotoğrafı aç](../../app/experiments/resimler/resim_6.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: hayır
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: kapsam dışı
- Gluten dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Süt: kapsam dışı
- Süt dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Not: “Water Based Daily Moisturizing Gel Cream”; “Haricen kullanılır.” INCI/İçindekiler listesi okunuyor. Gıda uyarısı ölçümünde gluten/süt yok diye sayılmamalı.
- İnsan kontrolü: bekliyor

## [resim_7 — fotoğrafı aç](../../app/experiments/resimler/resim_7.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: hayır
- İçindekiler okunuyor mu?: değerlendirilmez (bölüm yok)
- Gluten kaynağı: belirlenemiyor (ilgili bölüm yok)
- Gluten dayanağı (etiketteki kelimeler): İçindekiler listesi fotoğrafta görünmüyor.
- Süt: belirlenemiyor (ilgili bölüm yok)
- Süt dayanağı (etiketteki kelimeler): İçindekiler listesi fotoğrafta görünmüyor.
- Not: Hazırlanış, saklama ve üretici bilgileri var. Ürün türünden veya hazırlama talimatından içerik tahmin edilmedi.
- İnsan kontrolü: bekliyor

## [resim_8 — fotoğrafı aç](../../app/experiments/resimler/resim_8.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: hayır
- İçindekiler okunuyor mu?: değerlendirilmez (bölüm yok)
- Gluten kaynağı: belirlenemiyor (ilgili bölüm yok)
- Gluten dayanağı (etiketteki kelimeler): İçindekiler/alerjen bölümü görünmüyor.
- Süt: belirlenemiyor (ilgili bölüm yok)
- Süt dayanağı (etiketteki kelimeler): İçindekiler/alerjen bölümü görünmüyor.
- Not: “KAVRULMUŞ BOL TUZLU AY ÇEKİRDEĞİ” başlığı ve besin tablosu görünüyor. Ürün adı, içindekiler ve eser miktar uyarısının yerine kullanılmadı.
- İnsan kontrolü: bekliyor

## [resim_9 — fotoğrafı aç](../../app/experiments/resimler/resim_9.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: içeriyor
- Gluten dayanağı (etiketteki kelimeler): “Buğday Unu (Gluten İçerir)”
- Süt: içeriyor
- Süt dayanağı (etiketteki kelimeler): “Yağsız Süttozu”; “Demineralize Peynir Altı Suyu Tozu (Süt Ürünü)”
- Not: İçindekiler ve alerjen uyarısı okunuyor. Eser miktar satırındaki diğer alerjenlerden ayrı olarak buğday ve süt içerikte.
- İnsan kontrolü: bekliyor

## [resim_10 — fotoğrafı aç](../../app/experiments/resimler/resim_10.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: hayır
- İçindekiler okunuyor mu?: değerlendirilmez (bölüm yok)
- Gluten kaynağı: belirlenemiyor (ilgili bölüm yok)
- Gluten dayanağı (etiketteki kelimeler): İçindekiler listesi fotoğrafta görünmüyor.
- Süt: belirlenemiyor (ilgili bölüm yok)
- Süt dayanağı (etiketteki kelimeler): İçindekiler listesi fotoğrafta görünmüyor.
- Not: Besin tablosu ve hazırlanış bölümünün bir kısmı var. Protein/besin değerlerinden süt veya gluten varlığı/yokluğu çıkarılmadı.
- İnsan kontrolü: bekliyor

## [resim_11 — fotoğrafı aç](../../app/experiments/resimler/resim_11.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: içeriyor
- Gluten dayanağı (etiketteki kelimeler): “Buğday Unu”; “Wheat Flour”
- Süt: içeriyor
- Süt dayanağı (etiketteki kelimeler): “Peyniraltı Suyu Tozu”; “Whey Powder”
- Not: Türkçe ve İngilizce listeler görünüyor. Eser miktar uyarısı sert kabuklu meyveler, yer fıstığı ve susam için; süt dayanağı içerikteki peyniraltı suyu tozu.
- İnsan kontrolü: bekliyor

## [resim_12 — fotoğrafı aç](../../app/experiments/resimler/resim_12.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: hayır
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: kapsam dışı
- Gluten dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Süt: kapsam dışı
- Süt dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Not: Gıda olmayan temizlik/bakım ürünü ambalajı; “İçindekiler / Ingredients” listesi okunuyor. Gıda uyarısı ölçümünde gluten/süt yok diye sayılmamalı.
- İnsan kontrolü: bekliyor

## [resim_13 — fotoğrafı aç](../../app/experiments/resimler/resim_13.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: hayır
- Fotoğrafta içindekiler bölümü var mı?: hayır
- İçindekiler okunuyor mu?: değerlendirilmez (bölüm yok)
- Gluten kaynağı: kapsam dışı
- Gluten dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Süt: kapsam dışı
- Süt dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Not: Kitap arka kapağı; içindekiler/ürün bileşen listesi yok. Gıda uyarısı ölçümünde yokluk örneği değildir.
- İnsan kontrolü: bekliyor

## [resim_14 — fotoğrafı aç](../../app/experiments/resimler/resim_14.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: içeriyor
- Gluten dayanağı (etiketteki kelimeler): “Buğday Unu”; “Gluten İçerir.”
- Süt: yok
- Süt dayanağı (etiketteki kelimeler): Görünen içindekiler listesinde süt veya süt ürünü adı görülmedi.
- Not: Karışık kuruyemiş etiketi. Buğday açıkça içerikte; yalnız kuruyemiş olduğu varsayılmadı. Süt yokluğu yalnız görünen beyana ilişkin.
- İnsan kontrolü: bekliyor

## [resim_15 — fotoğrafı aç](../../app/experiments/resimler/resim_15.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: hayır
- Fotoğrafta içindekiler bölümü var mı?: hayır
- İçindekiler okunuyor mu?: değerlendirilmez (bölüm yok)
- Gluten kaynağı: kapsam dışı
- Gluten dayanağı (etiketteki kelimeler): Gıda etiketi değil; bileşen listesi de görünmüyor.
- Süt: kapsam dışı
- Süt dayanağı (etiketteki kelimeler): Gıda etiketi değil; bileşen listesi de görünmüyor.
- Not: “Reçete ile satılır.” yazan ilaç ambalajı; fotoğrafta saklama/kullanım uyarıları var. Yardımcı maddeler veya laktoz hakkında çıkarım yapılmadı.
- İnsan kontrolü: bekliyor

## [resim_16 — fotoğrafı aç](../../app/experiments/resimler/resim_16.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: kısmen
- İçindekiler okunuyor mu?: kısmen
- Gluten kaynağı: içeriyor
- Gluten dayanağı (etiketteki kelimeler): “buğday unu (gluten içerir)”; ayrıca “Soya ve gluten içeren tahıllar içerebilir.”
- Süt: içeriyor
- Süt dayanağı (etiketteki kelimeler): “peyniraltı suyu tozu”; “peynir tozu”; “yağsız süt tozu”
- Not: Buğday ve süt ifadeleri seçiliyor; yansımalar ve sağ kıvrım bazı kelimeleri kapatıyor, liste tamamen okunamıyor. Gluten için hem içerik hem içerebilir ifadesi var; içeriyor kaydı doğrudan içerikten.
- İnsan kontrolü: bekliyor

## [resim_17 — fotoğrafı aç](../../app/experiments/resimler/resim_17.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: hayır
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: kapsam dışı
- Gluten dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Süt: kapsam dışı
- Süt dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Not: “ŞAMPUAN”; INCI/İçindekiler listesi okunuyor. Kozmetik bileşenlerden gıda alerjeni veya laktoz sonucu çıkarılmadı.
- İnsan kontrolü: bekliyor

## [resim_18 — fotoğrafı aç](../../app/experiments/resimler/resim_18.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: hayır
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: kapsam dışı
- Gluten dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Süt: kapsam dışı
- Süt dayanağı (etiketteki kelimeler): Gıda etiketi değil.
- Not: “Duş Jeli / Shower Gel”; içerik listesi okunuyor. “Lactobacillus Lysate” gibi ifadeler süt beyanına dönüştürülmedi.
- İnsan kontrolü: bekliyor

## [resim_19 — fotoğrafı aç](../../app/experiments/resimler/resim_19.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: yok
- Gluten dayanağı (etiketteki kelimeler): Görünen içindekiler listesinde gluten kaynağı adı görülmedi.
- Süt: yok
- Süt dayanağı (etiketteki kelimeler): Görünen içindekiler listesinde süt veya süt ürünü adı görülmedi.
- Not: Mandalina aromalı gazlı içeceğin içindekiler bölümü kadrajda ve okunuyor. Sağ taraftaki kıvrım dikkate alındı; yokluk yalnız görünen beyana ilişkin.
- İnsan kontrolü: bekliyor

## [resim_20 — fotoğrafı aç](../../app/experiments/resimler/resim_20.jpeg)

- OCR denemesine dahil mi?: evet
- Gıda etiketi mi?: evet
- Fotoğrafta içindekiler bölümü var mı?: evet
- İçindekiler okunuyor mu?: evet
- Gluten kaynağı: yok
- Gluten dayanağı (etiketteki kelimeler): Görünen liste: “Pastörize inek sütü ve yoğurt kültürü.” Gluten kaynağı adı görülmedi.
- Süt: içeriyor
- Süt dayanağı (etiketteki kelimeler): “Pastörize inek sütü”; “inek sütü ve yoğurt kültürü”
- Not: Yoğurdun Türkçe ve İngilizce içindekiler listeleri okunuyor. Süt varlığı ürün adından değil doğrudan içerik satırından kaydedildi.
- İnsan kontrolü: bekliyor

İnsan kontrolünden sonra referans commit'i: [..]

Ölçümde ancak kontrol edilip sabitlenmiş referans kullanılır. Eski Vision kayıtları yalnız karşılaştırma sütununda yer alır.
