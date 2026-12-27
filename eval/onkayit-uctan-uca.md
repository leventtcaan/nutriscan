# Ön kayıt: uçtan uca ölçüm

> **Durum:** taslak, 27 Aralık 2026. Bu dosya saha paketleri okutulmadan **önce** dondurulur (tek commit; sonra değişmez).
> `[..]` olan yerler ekip kararıdır; yanındaki öneridir, karar değildir. Eşleme sınavının ön kaydı ayrıdır (`docs/tasarim/09-degerlendirme-protokolu.md` §4).

> **Yöntem değişikliği, 27 Aralık 2026 (etiket yazılmadan ve ölçüm yapılmadan önce):** referansı iki insan yerine **iki yapay zekâ modeli**
> bağımsız yazar; uyuşmazlıkları bir kişi çözer. Ayrıntı §4 ve §5. Rapor bunu her sayının yanında söyler; "insan etiketli" denmez.

## 1. Soru
Kişi paketi telefonla çektiğinde, ekranda gördüğü sonuç etiketin gerektirdiği sonuç mu?

Tek bir "doğruluk" sayısı **verilmez**. Örnek: 100 paketin 90'ı buğdaysızsa her pakete "sorun yok" diyen program %90 doğru
çıkar ve çölyaklı birine buğdaylı 10 paketin hepsini kaçırır. İki yanlışın bedeli eşit değildir; ayrı sayılırlar.

## 2. Ölçüler
Birim **pakettir**. Paketin herhangi bir fotoğrafında olan hata pakete yazılır; aynı paketin iki fotoğrafı iki deneme değildir.
Her durum (çölyak, laktoz) ayrı raporlanır, toplanmaz. Aralık: Wilson %95.

| Ölçü | Pay | Payda |
|---|---|---|
| **Kaçan uyarı** (en kritik) | sistemin sonucu referanstan hafif | referansı "Uygun değil" ya da "Dikkat" olan paketler |
| … bunlardan "Engel bulunmadı" denen | sistem "Engel bulunmadı" dedi | aynı |
| Gereksiz uyarı | sistemin sonucu referanstan ağır (09 §5) | referansı "Uygun değil" olmayan paketler |
| Doğrulanamadı | sistem "Doğrulanamadı" dedi | bütün paketler |

- Okuyucu içindekiler listesini bulamazsa sonuç "Doğrulanamadı" sayılır; uyarı gerekiyorsa **kaçan uyarıdır**.
- Eksik okunan fotoğrafta "Engel bulunmadı", uygulamadaki gibi "Doğrulanamadı" sayılır.
- Okuması hiç alınmamış fotoğraf ölçülmemiştir; paydaya girmez ve raporda adıyla yazılır.
- Aynı ölçüler iki etiketleyicinin **kendi yazdığı metinle** de alınır. Orada da olan hata motorundur; yalnız okuyucuda olan okumanındır.

Ek ölçüler (paket başına toplanır, aralık paketleri yeniden örnekleyerek; tohum 2026, 2000 tekrar; hiç hata yoksa aralık yazılmaz):
harf hata oranı (iki etiketleyicinin aynı yazdığı satırlarda; her satır okunan metnin en benzeyen yerine karşı, fazladan okunan yazı sayılmaz), aynısı Türkçe harf farkı sayılmadan, atlanan satır, okumada
kaybolan kavram, tanınmayan ifade. Kavramın **doğru** kavram olup olmadığını eşleme sınavı ölçer (`python -m eval.kod run`).

## 3. Atlanan satır tanımı
Pakette bir satırın harflerinin %40'ından fazlası okunan metnin hiçbir yerinde karşılık bulmuyorsa satır atlanmıştır.
Dayanak (referans kullanılmadan, elimizdeki Mac ve iOS okumalarında): başka bir pakete ait, en az 15 harfli satırların
yaklaşık %95'i ya da fazlası %40'ın üstünde kalıyor; aynı satırın kötü okunmuş hâli genelde %25'in altında. **Sınır:** 15 harften
kısa satır başka bir yere tesadüfen benzeyebilir; o yüzden atlanan satır sayısı olduğundan az çıkabilir.

## 4. Referans
- **Etiketleyiciler:** Claude ve Codex (iki ayrı firma). İkisi de fotoğrafın kendisine bakar. Yalnız karışık adlı fotoğrafların ve
  `eval/etiketleme/tarif.md`'nin olduğu bir klasör görürler; OCR çıktısı, motorun sonucu, ürün adı ve birbirleri yoktur. Metin okuma aracı çalıştırmaları yasaktır.
  Etiketleri yazan Claude ajanı, bu projenin okumalarını görmemiş temiz bir oturumdur.
- **Dondurma:** iki dosyanın SHA-256 karması karşılaştırmadan önce yazılır.
- **Uyuşmazlık:** ölçüme girmez. Uygunluk, sonuç ya da kritik kelime ayrışırsa bir kişiye sorulur (en çok 15 madde); sıra: uygunluk, sonuç, kritik
  kelime; kendi içinde fotoğraf sırası. Sorulmayanlar sayılarıyla raporlanır.
- **Uyum:** Cohen kappa, karar öncesi. Uyum doğruluk değildir: iki model bulanık bir kelimeyi aynı yanlış kelimeye tamamlayabilir.
  Ayrıca zor fotoğraflar daha çok ayrışıp ölçüm dışında kalır; bu yüzden sonuç **olduğundan iyi** çıkabilir. Ölçüm dışında kalan paket sayısı tabloda durur.
- Sonuç tanımları taslak kural tablosundan yazıldı (CEL-01…06, LAK-01…03). Ölçüm **okuma + eşleme + kuralın uygulanmasını** sınar; kuralın
  tıbben doğru olduğunu sınamaz. "Laktozsuz" yazan ürün için kural yoktur; laktoz ölçümüne girmez, sayılır.

## 5. Kümeler
| Küme | Ne | Ne için |
|---|---|---|
| `gelistirme` | `resim_1`–`resim_20` | Okuma kodu ve sözlük bunlara bakılarak yazıldı. Genelleme iddiası taşımaz. |
| `off` | Open Food Facts, Türkiye, en çok 60 içindekiler fotoğrafı | Geliştirmede kullanılmamış fotoğraflar. Bu gecenin asıl tablosu. |
| `saha` | mağazadan toplanacak paketler | Kabul ölçütleri yalnız burada uygulanır. |
| `off-gorulmus` | `off`'un, sözlük büyütülürken metnine bakılmış paketleri | Ayrı raporlanır; başarı sayısı buradan verilmez. |

**Ek, 27 Aralık 2026 04:10 (güncel main ölçülmeden önce):** #115 sözlüğü OFF Türkiye etiketlerinin %70'ine bakarak büyüttü. Metni o bölümde olan paketler
`off-gorulmus` olur (`eval/kod/leakage.py`); asıl tablo kalan `off` paketleridir. Aynı gece 36 paketlik bir ara tablo #96 sürümüyle görülmüştür; ölçümün kuralları
bu ekten başka değişmedi. Kaçan uyarının nedeni sınıf olarak yazılır (okuma · bölme · sözlük · kural), örnek verilmez.

Kümeler toplanmaz. `off` için: resmî dökümün Türkiye satırları; kategori başına kota (bisküvi/kek 12, gofret 8, çikolata 10, süt ürünü 12,
makarna 6, un 4, glutensiz 8); kategori içinde tohum **20261227** ile rastgele sıra; Türkçe içindekiler fotoğrafı seçilmiş ilk ürünler.
`tests/eslesme/off_etiketler.csv`'deki 60 ürün **çıkarılır** (sözlük onlarla kuruldu). Sınır: bu fotoğrafları gönüllüler çekmiş ve kırpmıştır; telefonda
bizim kullanıcımızın çekeceğinden kolay ya da zor olabilir. Kategori payları kota ile konduğundan market geneline oranlanmaz.

`docs/prototip/` içindeki `gofret`, `kuruyemis`, `yogurt`, `resim_3`, `resim_14`, `resim_20`'nin kırpılmış hâlleridir; `biskuvi` gerçek paket değildir.

## 6. Kabul ölçütleri (ölçmeden önce doldurulacak)
| Ölçüt (saha, telefon okuyucusu, durum başına) | Karar | Öneri | Gerekçe |
|---|---|---|---|
| Uyarı gerektiren en az paket | `[..]` | 35 | 35 pakette sıfır kaçan uyarı bile gerçek oranın %10'a kadar çıkabileceği anlamına gelir (Wilson üst sınırı %9,9). %5 demek için 73 paket gerekir. |
| Uyarı gerekirken "Engel bulunmadı" denen | `[..]` | 0 | Kişi ürünü yer. Tek örnek bile incelenmeden sürüm çıkmaz. |
| Kaçan uyarı, oran | `[..]` | en çok %5, üst sınır en çok %15 | Kalan kaçanlar "Doğrulanamadı" ya da daha hafif uyarıdır; kişi en azından uyarılır ama güvenle alamaz. |
| Gereksiz uyarı | `[..]` | en çok %15 | Yenebilir ürünü geri bıraktırır; sık olursa kişi uyarıyı ciddiye almaz. |
| Doğrulanamadı | `[..]` | sınır yok, yalnız rapor | Çölyakta "glutensiz" yazmayan temiz ürünün doğru cevabı budur. Sınır koymak tahmini ödüllendirir. |
| Uzlaşma öncesi kappa | `[..]` | en az 0,80 | 09 §3 ile aynı. Altındaysa tanımlar belirsizdir: kılavuz düzeltilir, yeni paketlerle yeniden etiketlenir. |
| Harf hata oranı | `[..]` | sınır yok, yalnız rapor | "Şeker" → "seker" zararsız, "süt" → "sit" zararlı; harf sayısı ikisini ayırmaz. |

Yüzde önerileri ekibin tartışması için başlangıçtır; bir yayına dayanmaz.

## 7. Dondururken yazılacaklar
Fotoğraf listesinin karması `[..]` · kural sürümü `[..]` · okuma kodu sürümü `[..]` · telefon ve iOS sürümü `[..]` · onaylayan iki kişi `[..]` · tarih `[..]`
