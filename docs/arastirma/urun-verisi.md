# Ürün verisi aday göstermeye yeter mi?

Ölçüm: 27 Aralık 2026 · Kaynak: [Open Food Facts](https://world.openfoodfacts.org) (OFF) resmî Parquet dökümü, commit `729fe5c0` ([ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), `data/kaynaklar.csv` › `off-turkiye`)
· Tekrarı: `python -m nutriscan.products report`

## Kısa cevap

**Hayır, tek başına yetmiyor.** 10.124 üründen yalnız **209'unun** etiketi hem baştan sona okunabiliyor hem son 24 ayda görülmüş. Bisküvide 328 üründen
çölyak için 1 aday çıkıyor. Uç bu yüzden kapalı kalmalı; veri bugün yalnız yolun çalıştığını gösterir.
Veri gerektirmeyen seçenek: [alisveris-rehberi.md](alisveris-rehberi.md).

Bugünkü servis **hiçbir durum için aday göstermez**: etkin kural satırı yok. Aşağıdaki aday sayıları taslak kurallar ölçüm için
bellekte açılarak bulundu; ürün sonucu değildir.

## Nerede eleniyorlar?

```mermaid
flowchart LR
  A["Yüklenen ürün<br/>10.124"] --> B["İçindekiler yazıyor<br/>2.480 (%24)"]
  B --> C["Metin Türkçe<br/>2.086"]
  C --> D["Her ifade sözlükte<br/>243 (%2,4)"]
  D --> G["Son 24 ayda görülmüş<br/>209"]
  G --> E["Çölyak adayı<br/>102"]
  G --> F["Laktoz adayı<br/>113"]
```

Dökümde 13.622 Türkiye ürünü bulundu; indirme bütçesi nedeniyle 10.139'u (%74) okundu, 15'inin barkodu ya da tarihi kullanılamadı.
Önce en çok Türkiye ürünü olan bloklar indi, yani küme rastgele örneklem değildir.

| Soru | Ölçülen |
|---|---|
| Türkçe etiketlerde tanınmayan ifade | %37,9 (13.166 / 34.724) |
| Kozmetik kelimesi (aqua, parfum, glycerin, phenoxyethanol) geçenler çıkarılınca (ilk yüklemede) | %31,7 |
| Tek bir tanınmayan ifade yüzünden elenen etiket | 381 |
| Kategorisi olmayan ürün | 4.608 (%46) |
| Şeker değeri olan · tuz ya da sodyum değeri olan | 4.053 · 3.614 |
| Türkçe etiketin yaşı (ortanca) | 138 gün |
| Son bir yılda görülen · iki yıldan eski | 1.639 · 266 |

"Görüldüğü tarih" paketin kaynaktaki son fotoğrafının günüdür; fotoğraf içindekiler tarafını göstermiyor olabilir.

## Kategoriye göre aday (taslak kurallarla)

Depodaki koşulu sağlayan ürün sayısıdır; uç bir kategoride en yeni 200 etikete bakar, en çok 20 aday döner.
"Okunabilen" sütunu son 24 ayda görülenleri sayar.

| Kategori | Ürün | Okunabilen | Çölyak | Laktoz | Diyabet | Hipertansiyon |
|---|---|---|---|---|---|---|
| Bisküvi | 328 | 7 | 1 | 1 | 0 | 3 |
| Tuzlu atıştırmalık | 266 | 8 | 0 | 2 | 2 | 0 |
| Çikolata | 259 | 13 | 5 | 1 | 0 | 8 |
| Süt ürünleri | 616 | 26 | 12 | 0 | 3 | 7 |
| Gazlı içecek | 280 | 18 | 4 | 4 | 1 | 2 |
| Tahıl ürünleri | 271 | 30 | 6 | 26 | 14 | 21 |
| Sürülebilir | 218 | 23 | 20 | 13 | 5 | 15 |
| Dondurulmuş | 332 | 1 | 1 | 1 | 0 | 1 |
| Et ürünleri | 231 | 1 | 0 | 0 | 0 | 0 |

**Eksik kategoriler:** en çok ihtiyaç duyulacak yerlerde (çölyak için bisküvi, kek ve kraker; laktoz için süt ürünleri; hazır yemek
ve et) aday yok denecek kadar az. En az 5 ürünü olan 510 kategoriden yalnız 47'sinde çölyak için 5 ve üzeri aday var.
Diyabet sayıları düşük: OFF değerin 100 g mı 100 ml mi olduğunu söylemediği için iki sınır birden aranıyor.
Fenilketonüri hiç aday vermez: kuralları uyarı üretemediği için her ürün temiz görünürdü.

## Adaylara elle bakınca ne çıktı?

İlk kapı yalnız "tanınmayan ifade yok" diyordu ve şu yanlış adayları verdi:

| Ürün | Kayıttaki içindekiler | Neden yanlış | Eklenen kapı |
|---|---|---|---|
| Çilekli probiyotik yoğurt (laktoz) | "Eker" | Marka adı "şeker"e benzetildi | Benzerlikle okunan ifade kabul edilmez; ürün adı da denetlenir |
| Beyaz çikolata (laktoz) | "Beyaz çikolata" | Bileşik gıda, sütü yazmıyor | Alt içeriği yazılmayan bileşik gıda kabul edilmez |
| Çikolatalı kremalı pasta (çölyak) | "Süt, …, kek, …" | Kek unu yazmıyor | Aynı |

Bu kapılar çölyak adayını 190'dan 145'e indirdi. Yüklerken marka ya da ürün adı içindekiler sayılmayınca 9 kayıt daha boş sayıldı
(142 aday). Ardından iki kapı eklendi:

| Kapı | Çölyak adayı | Laktoz adayı |
|---|---|---|
| Önce | 142 | 135 |
| + OFF'un ayrı "içerir" ve "içerebilir" alanları | 120 | 124 |
| + son 24 ayda görülmüş olma | 102 | 113 |

Alerjen alanları metinden ayrı sütunda durur (`declared_allergens`, `declared_traces`) ve yalnız aday düşürür. 1.345 üründe "içerir",
566'sında "içerebilir" kaydı var. Tanımadığımız bir değer ("tr:sütü") tahmin edilmez; ürün aday olmaz.

**Kalan 102'nin doğruluğu ölçülmedi.** Boş alerjen alanı "uyarı yok" demek değildir; kaydı giren kişi yazmamış olabilir.

## Hangi index neyi hızlandırdı?

PostgreSQL 18.6, yerel, veri bellekte; `EXPLAIN ANALYZE`, 9 koşunun ortancası (ms).

| Adım | Atıştırmalık (1.554 ürün) | Bisküvi (328) | Çay |
|---|---|---|---|
| 1. İlk sorgu: bütün ürünlerin son etiketini bul, sonra kategoriyi seç | 7,60 | 5,76 | 4,48 |
| 2. Sorgu çevrildi: önce kategori, sonra yalnız o ürünlerin son etiketi (`LATERAL`) | 5,78 | 2,56 | 1,10 |
| 3. `product_category (category, product_id)` index'i eklendi | 4,82 | 1,60 | 0,13 |

- **Neden bu index?** Birincil anahtar `(product_id, category)` ürüne göre sıralı. "Bu kategoride kim var?" sorusu 31.435 satırın
  tamamını okuyordu (229 sayfa, 0,98 ms). Ters sıralı index aynı işi 5 sayfada, 0,03 ms'de yapıyor.
- **Son etiketi bulmak** için ayrı index gerekmedi: `UNIQUE (product_id, source, source_version)` kısıtının index'i yetiyor.
- **Kavrama göre index eklenmedi:** servis kavramdan ürüne giden bir sorgu yapmıyor. Kullanılmayan index yalnız yazmayı yavaşlatır.
- **Asıl süre veritabanında değil:** iki durum seçiliyken ucun tamamı atıştırmalıkta 99 ms, bisküvide 27 ms. Kalanı kural motorudur.
- 10 bin üründe kazanç milisaniyedir; index bugün zorunlu değil, veri büyüdükçe fark açılır.

## İçindekisi olmayan üründe ad ne söyler?

868/869 ile başlayan 8.579 ürünün çoğunda ad var, içindekiler yok. "Yağsız Taze Lor Peyniri" adı sütü zaten söylüyor. `products/find.py` `name_foods` addaki
gıdayı bulur; sonuç yalnız uyarı olabilir, "Engel bulunmadı" olamaz.

Ölçüm (28 Aralık 2026, yedi durum: çölyak ve altı alerji): içindekisi Türkçe kayıtlı ürünlerde addan çıkan 320 uyarının 305'ini içindekiler de verdi. Kalan 15'ine
tek tek bakıldı: 4'ünde içindekiler alanında besin tablosu ya da "Unknown" yazıyor, çoğunda içindekiler okunuşu ya da kaydı eksik. Gerçek yanılma örneği "Peynirli
Mısır Çerezi" (peynir aromalı çeşni). İçindekisi olmayan 947 üründe artık addan uyarı çıkıyor. Yanılma yönü bilerek uyarıdan yanadır; ekran ada göre bakıldığını yazar
ve paketin arkasını ister.

"Glutensiz", "laktozsuz", "vegan", "aromalı" gibi bir şey geçen addan hiçbir şey çıkarılmaz. Kremalı ve soslu gibi dolgular da sayılmaz.

## Paket fotoğrafları ne ekliyor?

Ölçüm 28 Aralık 2026, 868 ve 869 ile başlayan 8.579 ürün, sekiz alerji ve hassasiyet, taslak kurallarla. Open Food Facts her
fotoğrafın üstündeki yazıyı da yayımlıyor; içindekiler listesini ve alerjen cümlelerini oradan ayırıyoruz.

| | Önce | Fotoğraflarla |
|---|---|---|
| En az bir uyarı verebildiğimiz ürün | 2.116 | 2.608 |
| Aynı, 100 g'da 5 g'dan çok şeker ya da 0,3 g'dan çok tuz da sayılınca | – | 4.072 |
| Yeni bir uyarı kazanan ürün | – | 701 |
| İçindekiler listesi yokken fotoğraftan bulunan | – | 788 |

- **Elle yazılan listeler uyarı cümlesini atlıyor.** Kazanılan uyarıların baktığımız 25 örneğinde neden hep paketteki
  "eser miktarda … içerebilir" ya da "alerjen uyarısı" cümlesiydi. Bu yüzden cümleler elle yazılmış listeye de ekleniyor ve
  öneri listesinden ürün düşürebiliyor.
- **Makinenin okuduğu yazı bozuk olabiliyor** ("sut" yerine "sit"). Bu yüzden yalnız uyarı ekler; ne olumlu sonuç verir ne de bir
  ürünü öneri yapar.

## Ön yüzden tanıma ne kadar tutuyor?

Ölçüm 29 Aralık 2026: telefonun kendi okuma kodu, gerçek boy ön yüz fotoğrafları. Ayar ilk 240 pakete bakılarak yapıldı; aşağıdaki
sayılar sonradan, tek kez bakılan **başka 240 paketin**. "Aynı seri": markası aynı, adı yakın başka ürün ya da boy.

| 240 paket | Önceki kural | Yeni: kendiliğinden çıkan kart | Yeni: düğmeyle açılan liste |
|---|---|---|---|
| Doğru ürün ilk sırada | 118 | 84 | 111 |
| Aynı seriden başka ürün | 34 | 19 | 27 |
| Bambaşka ürün | 43 | **10** | 31 |
| Öneri yok | 45 | 127 | 71 |
| Ürün listemizde **olmasaydı** bambaşka ürün | 82 | **19** | 49 |

- **Neden susmayı seçtik:** listemizde olmayan ürün markette sıradandır. Önceki kural o durumda 240 paketin 174'ünde bir ürün öneriyordu.
- **Kural:** kart için adın %80'i (seyrek kelime daha ağır), liste için %60'ı pakette olmalı. Pakette başka bir marka yazıyorsa ürün elenir.
- **Telefonda çalışır.** Uygulama 7.811 adı günde bir indirir (147 KB) ve eşleştirmeyi kendisi yapar; ön yüzdeki yazı sunucuya gitmez.
  Servis ile telefonun aynı sonucu verdiğini `tests/golden/front-matching.json` denetler; bu 240 pakette de fark çıkmadı.
- **Hızlı okuma içindekiler yüzünü ön yüz sanabilir.** 60 gerçek etiketin 9'unda başlığı kaçırdı. Bu yüzden 300 harften çok yazı varsa
  kısayol kullanılmaz (ön yüzlerin onda dokuzu 222 harfin altında).

### Kardeş çeşitler

Ölçüm 29 Aralık 2026: listedeki 2.000 ürünün marka ve adı ön yüz yazısı gibi verildi (fotoğraf okuması değil, yalnız eşleştirme kuralı).

| 2.000 ürün | Önce | Sonra |
|---|---|---|
| Yalnız doğru ürün kesin | 1.339 | 1.461 |
| Doğru ürünün yanında başka ürün de kesin | 578 | 456 |
| Yalnız yanlış ürün kesin | 3 | 3 |

Kural: pakette yazan bir sözcük daha iyi eşleşen üründe var, bunda yoksa ve bunun adında pakette yazmayan bir sözcük varsa ("Meyveli" paketin yanında "Kakaolu"), kesin sayılmaz.

Bu tablo ilk 1.521 Şok listesiyle ölçüldü. Liste sayısı 3.820'ye çıkınca (10.825 ad, 5.255'inin içindekileri var) aynı yöntemle yeni bir
2.000'lik örneklemde yalnız doğru 1.450, yanında başka ürün 467, yalnız yanlış 2 çıktı.

## Kayıtlı içindekilerin içinde ne var?

Elle yazılmış 2.480 listenin 258'inde listeden fazlası var: başka diller, fabrika adresi, pişirme tarifi. Ortalama 858 harf, asıl liste 372.
Metni kısaltıp kurallara öyle vermek 25 üründe bir uyarıyı kaybettiriyordu (ör. yumurta yalnız başka dildeki listede). Bu yüzden
**kurallar metnin tamamını okur, ekran yalnız listeyi gösterir**; sonucu belirleyen kelime listenin dışındaysa ekranda ayrıca yazar.

## Bilinmeyen paketi yapay zekâ ne kadar doğru okuyor?

Ölçüm 29 Aralık 2026, `deepseek-flash`, sıcaklık 0, `explain/prompts/paket_v1.md`. Fotoğraflar Open Food Facts'in açık deposundan; ölçümden sonra silindi.

| Deneme | Sonuç |
|---|---|
| Yalnız ön yüz, 60 paket (Nutella, Coca-Cola gibi modelin tanıyacağı ürünler dahil) | Hiçbirinde içindekiler **uydurmadı**; adı ve markayı yazdı, gerisini boş bıraktı |
| İçindekiler yüzü, 22 paket (bütün fotoğraf + dört yakın parça) | Elle yazılmış listedeki kelimelerin ortalama %89'unu buldu; 11 pakette %95 ve üstü |
| Aynı paketler, yalnız bütün fotoğraf | %89 (21 paket); bir pakette cevap yarım kaldı |
| Süre | Ortanca 3,2 sn, en uzun 5,8 sn |

- **%89'un bir kısmı eski kayıttan:** fotoğrafına tek tek bakılan iki paketten mayonezde model listeyi doğru yazmış, elle yazılmış kayıt eskiymiş.
- **Yanlış da okuyor:** ışık yansıyan bir kutuda "siyah çay ekstraktı"nı atlayıp olmayan "şeftali ekstraktı"nı yazdı. Bu yüzden okunan metin yalnız uyarı verebilir.
- Küçük bir örneklem; oranlar genellenmemeli. Maliyet: beş görüntülü bir okuma 6.000 kadar girdi birimi tutuyor.

## Ön yüzü yapay zekâ okuyunca ürün bulunuyor mu?

Ölçüm 29 Aralık 2026 gece: listemizden rastgele 120 ürünün (60'ı süt, yoğurt, ayran, peynir) 320 piksellik ön yüz resmi, tek fotoğraf. Okunan marka ve ad, telefondaki ad listesinde arandı.

| Ne oldu | Paket |
|---|---|
| Ürün kendiliğinden açılırdı, doğru ürün | 33 (8'i aynı ürünün başka boyu ya da ikinci kaydı) |
| Ürün kendiliğinden açılırdı, yanlış ürün | 1 (marka da aranınca artık soruluyor) |
| "Hangisi?" soruldu, doğru kayıt listede | 36 |
| "Hangisi?" soruldu, doğru kayıt yok; okunan ad son seçenek | 20 |
| Kayıt yok, okunan ad açılır | 17 |
| Ad okunamadı | 13 |

- Tek fotoğraf ortanca 1,3 sn sürdü ve 750 kadar girdi birimi tuttu; beş fotoğraflı okuma 6.000 kadar tutuyor. Beş fotoğraf artık yalnız küçük yazı için gidiyor.
- Telefonun emin olmadığı adaylar arasında doğru ürün çoğu zaman yok, bu yüzden izin varsa kullanıcıya sormadan önce yapay zekâ bakıyor.
- "Laktozsuz", "glutensiz" gibi bir söz pakette var, kayıtta yoksa ürün "kesin" sayılmıyor. Böyle kayıtları tümden elemek 240 pakette 4 doğru ürünü kaybettirip hiçbir yanlışı önlemediği için yapılmadı.
- Resimler küçük olduğu için gerçek telefonda ad daha iyi okunabilir; bu ölçülmedi.

## Adı bilinen ürünün içindekileri nereden gelir?

Ölçüm 29 Aralık 2026, `deepseek-flash`. İçindekilerini Şok kaydından bildiğimiz rastgele ürünler; aramada Şok kapalı. Karşılaştırma: iki listenin 19 durum için taslak kurallardan aldığı sonuç.

| Yol | Liste veren | Gerçek uyarılardan yakalanan |
|---|---|---|
| Modelin hafızası ("bu üründe ne var?"), 120 ürün | 102 | 156 / 347 (%45) |
| İnternette arama, aynı 120 ürün, denetimsiz ilk sürüm | 84 | 249 / 296 (%84) |
| İnternette arama, yeni 120 ürün, uygulamadaki sürüm (marka denetimi, kapalı marketler) | 71 (%59) | 184 / 241 (%76); "Uygun değil"lerin 81 / 87'si (%93) |

- **Hafıza kullanılmıyor.** Emin bir dille eksik liste yazıyor; alerjisi olan biri için en tehlikeli yanlış bu.
- Kaçanların çoğu "eser miktarda" cümlesi: mağaza sayfaları onu sık sık yazmıyor. Bu yüzden bulunan liste "Engel bulunmadı" diyemez.
- Aramadaki sürüm 9 uyarıyı fazladan verdi; bir kısmında Şok kaydı eksikti.
- Süre ortanca 2,0 sn, on aramadan dokuzunda 2,8 sn altında, en uzun 4,3 sn. Kamera bu sırada açık kalır.
- Arama Migros, Macrocenter, CarrefourSA, Getir, A101, Mopaş ve Bizim Toptan sayfalarını istemez, gelirse atar.

## Sonraki adım için öneri

1. Ürün adayı yerine önce [alışveriş rehberi](alisveris-rehberi.md) gösterilsin.
2. Sözlük, tek ifade yüzünden elenen 381 etiketten başlayarak büyütülsün. En sık geçen gıda ifadeleri: pamuk (yağı), baharat
   karışımı, beta karoten, gliserol, peynir mayası.
3. Bisküvi ve süt ürünlerinde etiketler raftan toplansın; OFF bu boşluğu kendi başına kapatmıyor.
4. Uç, adaylar bir insan tarafından örneklemle denetlenmeden açılmasın.
