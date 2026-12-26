# Ön kayıt: uçtan uca ölçüm

> **Durum:** taslak, 27 Aralık 2026. Bu dosya saha paketleri okutulmadan **önce** dondurulur (tek commit; sonra değişmez).
> `[..]` olan yerler ekip kararıdır; yanındaki öneridir, karar değildir. Eşleme sınavının ön kaydı ayrıdır (`docs/tasarim/09-degerlendirme-protokolu.md` §4).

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
- Aynı ölçüler önce **insanın yazdığı metinle** alınır. Orada da olan hata motorundur; yalnız okuyucuda olan hata okumanındır.

Ek ölçüler (paket başına toplanır, aralık paketleri yeniden örnekleyerek; tohum 2026, 2000 tekrar; hiç hata yoksa aralık yazılmaz):
harf hata oranı (ekleme + silme + değiştirme / referans harfi), aynısı Türkçe harf farkı sayılmadan, atlanan satır, okumada
kaybolan kavram, tanınmayan ifade. Kavramın **doğru** kavram olup olmadığını eşleme sınavı ölçer (`python -m eval.kod run`).

## 3. Atlanan satır tanımı
Pakette bir satırın harflerinin %40'ından fazlası okunan metnin hiçbir yerinde karşılık bulmuyorsa satır atlanmıştır.
Dayanak (referans kullanılmadan, elimizdeki Mac ve iOS okumalarında): başka bir pakete ait, en az 15 harfli satırların
yaklaşık %95'i ya da fazlası %40'ın üstünde kalıyor; aynı satırın kötü okunmuş hâli genelde %25'in altında. **Sınır:** 15 harften
kısa satır başka bir yere tesadüfen benzeyebilir; o yüzden atlanan satır sayısı olduğundan az çıkabilir.

## 4. Referans
- İki kişi, birbirinin ve programın cevabını görmeden yazar. Uzlaşma öncesi Cohen kappa durum başına raporlanır.
- Sonuç tanımları `eval/etiketleme/index.html` içindedir ve taslak kural tablosundan yazılmıştır (CEL-01…06, LAK-01…03).
  Yani bu ölçüm **okuma + eşleme + kuralın uygulanmasını** sınar; kuralın tıbben doğru olduğunu sınamaz. Onu iki kişilik kural
  onayı sağlar. Kural değişirse sonuç cevapları yeniden yazılır, metinler kalır.
- Fotoğraf eleme de iki kişiliktir: gıda değil · Türkçe liste fotoğrafta yok · insan gözüyle okunmuyor.
- Yapay zekâ ya da metin okuma aracı referans yazmaz.

## 5. Kümeler
| Küme | Ne | Ne için |
|---|---|---|
| `gelistirme` | `resim_1`–`resim_20` (20 fotoğraf) | Aracı denemek. Okuma kodu ve sözlük bu fotoğraflara bakılarak yazıldı; buradaki sayı genelleme iddiası taşımaz. |
| `saha` | mağazadan toplanacak yeni paketler | Kabul ölçütleri yalnız burada uygulanır. |

`docs/prototip/` içindeki `gofret`, `kuruyemis`, `yogurt` listeye alınmadı: `resim_3`, `resim_14`, `resim_20`'nin yeniden kırpılmış
hâlleridir, yeni paket değildir. `biskuvi` gerçek paket değildir.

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
