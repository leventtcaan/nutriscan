# Ürün verisi aday göstermeye yeter mi?

Ölçüm: 27 Aralık 2026 · Kaynak: Open Food Facts (OFF) resmî Parquet dökümü, commit `729fe5c0` (ODbL, `data/kaynaklar.csv` › `off-turkiye`)
· Tekrarı: `python -m nutriscan.products report`

## Kısa cevap

**Hayır, tek başına yetmiyor.** 10.124 üründen yalnız **247'sinin** etiketi baştan sona okunabiliyor. Bisküvide 328 üründen
çölyak için 1 aday çıkıyor. Uç bu yüzden kapalı kalmalı; veri bugün yalnız yolun çalıştığını gösterir.

Bugünkü servis **hiçbir durum için aday göstermez**: etkin kural satırı yok. Aşağıdaki aday sayıları taslak kurallar ölçüm için
bellekte açılarak bulundu; ürün sonucu değildir.

## Nerede eleniyorlar?

```mermaid
flowchart LR
  A["Yüklenen ürün<br/>10.124"] --> B["İçindekiler yazıyor<br/>2.489 (%25)"]
  B --> C["Metin Türkçe<br/>2.093"]
  C --> D["Her ifade sözlükte<br/>247 (%2,4)"]
  D --> E["Çölyak adayı<br/>145"]
  D --> F["Laktoz adayı<br/>138"]
```

Dökümde 13.622 Türkiye ürünü bulundu; indirme bütçesi nedeniyle 10.139'u (%74) okundu, 15'inin barkodu ya da tarihi kullanılamadı.
Önce en çok Türkiye ürünü olan bloklar indi, yani küme rastgele örneklem değildir.

| Soru | Ölçülen |
|---|---|
| Türkçe etiketlerde tanınmayan ifade | %37,9 (13.169 / 34.731) |
| Kozmetik kelimesi (aqua, parfum, glycerin, phenoxyethanol) geçenler çıkarılınca | %31,7 |
| Tek bir tanınmayan ifade yüzünden elenen etiket | 384 |
| Kategorisi olmayan ürün | 4.608 (%46) |
| Şeker değeri olan · tuz ya da sodyum değeri olan | 4.053 · 3.614 |
| Türkçe etiketin yaşı (ortanca) | 138 gün |
| Son bir yılda görülen · iki yıldan eski | 1.641 · 267 |

"Görüldüğü tarih" paketin kaynaktaki son fotoğrafının günüdür; fotoğraf içindekiler tarafını göstermiyor olabilir.

## Kategoriye göre aday (taslak kurallarla)

| Kategori | Ürün | Okunabilen | Çölyak | Laktoz | Diyabet | Hipertansiyon |
|---|---|---|---|---|---|---|
| Bisküvi | 328 | 8 | 1 | 1 | 0 | 4 |
| Tuzlu atıştırmalık | 266 | 11 | 3 | 8 | 3 | 0 |
| Çikolata | 259 | 15 | 11 | 2 | 0 | 10 |
| Süt ürünleri | 616 | 34 | 26 | 1 | 7 | 17 |
| Gazlı içecek | 280 | 18 | 4 | 4 | 1 | 2 |
| Tahıl ürünleri | 271 | 30 | 6 | 29 | 15 | 23 |
| Sürülebilir | 218 | 27 | 23 | 14 | 5 | 16 |
| Dondurulmuş | 332 | 1 | 1 | 1 | 0 | 1 |
| Et ürünleri | 231 | 1 | 0 | 0 | 0 | 0 |

**Eksik kategoriler:** en çok ihtiyaç duyulacak yerlerde (çölyak için bisküvi, kek ve kraker; laktoz için süt ürünleri; hazır yemek
ve et) aday yok denecek kadar az. En az 5 ürünü olan 510 kategoriden yalnız 57'sinde çölyak için 5 ve üzeri aday var.
Diyabet sayıları düşük: OFF değerin 100 g mı 100 ml mi olduğunu söylemediği için iki sınır birden aranıyor.
Fenilketonüri hiç aday vermez: kuralları uyarı üretemediği için her ürün temiz görünürdü.

## Adaylara elle bakınca ne çıktı?

İlk kapı yalnız "tanınmayan ifade yok" diyordu ve şu yanlış adayları verdi:

| Ürün | Kayıttaki içindekiler | Neden yanlış | Eklenen kapı |
|---|---|---|---|
| Çilekli probiyotik yoğurt (laktoz) | "Eker" | Marka adı "şeker"e benzetildi | Benzerlikle okunan ifade kabul edilmez; ürün adı da denetlenir |
| Beyaz çikolata (laktoz) | "Beyaz çikolata" | Bileşik gıda, sütü yazmıyor | Alt içeriği yazılmayan bileşik gıda kabul edilmez |
| Çikolatalı kremalı pasta (çölyak) | "Süt, …, kek, …" | Kek unu yazmıyor | Aynı |

Bu kapılar çölyak adayını 190'dan 145'e indirdi. **Kalan 145'in doğruluğu ölçülmedi**; yalnız bir kısmına gözle bakıldı.

**Bilinen açık:** okunabilen 247 etiketin yalnız 7'sinde "içerebilir" uyarısı var. OFF bu bilgiyi ayrı alanda da tutuyor ve
biz o alanı almıyoruz. Bir çikolata "eser miktarda gluten" uyarısı kayda yazılmadığı için aday olabilir.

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

## Sonraki adım için öneri

1. OFF'un `traces` ve `allergens` alanları alınsın; yalnız riski artırmak için kullanılsın.
2. Sözlük, tek ifade yüzünden elenen 384 etiketten başlayarak büyütülsün. En sık geçen gıda ifadeleri: pamuk (yağı), baharat
   karışımı, beta karoten, gliserol, peynir mayası.
3. Bisküvi ve süt ürünlerinde etiketler raftan toplansın; OFF bu boşluğu kendi başına kapatmıyor.
4. Uç, adaylar bir insan tarafından örneklemle denetlenmeden açılmasın.
