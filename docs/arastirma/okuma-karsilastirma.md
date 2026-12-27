# İki okuyucu nerede ayrışıyor, hangisi sonucu değiştiriyor?

> 27 Aralık 2026. Aynı fotoğraflar, aynı Apple Vision kodu, iki ortam: **Mac** (macOS 26, Türkçe biliyor) ve **iOS 18.1
> simülatörü** (Türkçe bilmiyor). Yeniden üretmek için: `python -m eval.kod.compare_readers`. Taslak kurallar açık.
> **Bu bir doğruluk ölçümü değildir.** Doğru metin henüz yazılmadı; iki okuma aynı yerde birlikte yanılmış olabilir.

**Kapsam:** iki okuması da olan 9 gıda görseli, yani 7 ayrı paket (`gofret` = `resim_3`, `kuruyemis` = `resim_14`; `yogurt`,
`resim_20`'nin kırpılmışı). iOS okuması olmayanlar: `resim_1`, `16`, `19`, `20`.

## Sonuç
İki okuyucu 9 görselin 8'inde çölyak ve laktoz için aynı sonuca varıyor. Ayrıştıkları tek görsel `yogurt`: iOS içindekiler
bölümünü hiç okumamış, laktoz uyarısı **Dikkat → Doğrulanamadı** düşmüş.

| Fark türü (Mac → iOS) | Kaç yerde | Tek başına sonucu değiştiren, bugün | #96'dan önce |
|---|---:|---:|---:|
| Yalnız Türkçe harf ("Yağsız" → "Yagsiz") | 98 | 0 | 1 (`resim_9`) |
| Harf hatası ("Peyniraltı" → "Peyniraiti") | 82 | 0 | 1 (`resim_11`) |
| Birleşen ya da bölünen kelime | 0 | 0 | 0 |
| Atlanan yazı | 2 | **1** (`yogurt`) | 1 |
| Fazla yazı | 1 | 0 | 0 |
| Karışmış parça (kelime sayısı da değişmiş) | 12 | 0 | 0 |

Harf hatası sayısına `resim_5` ve `resim_11`'in yabancı dildeki satırları da girer.

**Okuması:** en sık hata en zararlı hata değil. Türkçe harf farkı en kalabalık satır ama #96'dan sonra zararsız; bir kez
olan "atlanan yazı" uyarıyı düşürüyor. Harf hata oranına bakan biri tam tersini düşünürdü.

## Uyarıyı düşüren kelimeler
Çoğu etikette süt ya da buğday birkaç kez geçer, biri bozulsa öteki yakalar. Aşağıdaki soru daha serttir: **etikette uyarı
veren tek kelime bu olsaydı ne olurdu?** Gerçek okumalardan 8 kelime uyarıyı kaybettiriyor (10 aranmıştı; 8 bulundu).
"Muhtemel aslı" bağlamdan çıkarıldı, referans değildir.

| # | Okunan | Muhtemel aslı | Okuyucu, görsel | Kaybolan |
|---|---|---|---|---|
| 1 | Yagsza Süit Tozu | Yağsız Süt Tozu | iOS, `resim_2` | laktoz: Dikkat |
| 2 | Tam Vngh Sit / NH | Tam Yağlı Süt Tozu | iOS, `resim_2` | laktoz: Dikkat |
| 3 | Tam Yogjh sit / N | Tam Yağlı Süt Tozu | Mac, `resim_2` | laktoz: Dikkat |
| 4 | Süt Urümü | Süt Ürünü | Mac, `resim_2` | laktoz: Dikkat |
| 5 | Süt Urün | Süt Ürünü | iOS, `gofret` | laktoz: Dikkat |
| 6 | inek siti | inek sütü | Mac, `yogurt` | laktoz: Dikkat |
| 7 | silt yağı | süt yağı | Mac, `yogurt` | laktoz: Dikkat |
| 8 | suray unu | buğday unu | Mac, `resim_16` | çölyak: Uygun değil |

Uyarısı kalanlar: "inek sunu", "sit proteini", "Peynir Alt Scryu Tozu", "Peyniraiti Suyu Tozu".

- **Zayıf nokta "süt".** Üç harfli kelimede bir yanlış harf kelimenin üçte biridir; güvenle düzeltilemez.
- Sekiz kelimenin beşi **Türkçe bilen** okuyucudan. Türkçe desteği tek başına çözüm değil.
- Hepsi "Doğrulanamadı"ya düşüyor, "Engel bulunmadı"ya değil. Kişi yanlış güvence almıyor ama uyarısını da almıyor.

## Çıkan işler (öneri)
1. **Atlanan satırı yakalamak**, harf düzeltmekten önce gelir. iOS `resim_2`'yi bozuk okuduğu hâlde "tam okundu" diyor; Mac aynı fotoğrafa "eksik" diyor.
2. Eksik dört fotoğrafı (`resim_1`, `16`, `19`, `20`) iOS'ta okutmak; sonra gerçek telefonda.
3. "süt" için bozuk yazımı kesin eşleşme saymadan "sorulması gereken kelime" yapmak.
