# İlk uçtan uca ölçüm

> 27 Aralık 2026 · ölçülen sürüm `9ab75c8` · taslak kurallar **ve taslak sözlük satırları** açık (kuru koşu) · kurallar önceden yazıldı: [ön kayıt](../../eval/onkayit-uctan-uca.md)
>
> **Referans insan etiketi değildir.** İki yapay zekâ modeli (Claude ve Codex) fotoğrafları bağımsız etiketledi; uyuşmazlıkları bir kişi çözecek.
> İki modelin anlaşması doğru olduklarını kanıtlamaz.

## Sonuç
**33 pakette** (Open Food Facts, sözlük büyütülürken bakılmamış) program uyarıların bir kısmını kaçırıyor. Kaçanların **hiçbirinde** "Engel
bulunmadı" denmedi; hepsi "Doğrulanamadı" oldu.

| Durum | Okuyucu | **Kaçan uyarı** | "Engel bulunmadı" denen | Gereksiz uyarı | Doğrulanamadı |
|---|---|---|---|---|---|
| Çölyak | iOS 18 (Türkçe yok) | **5/19** · %26 [%12–%49] | 0/19 [%0–%17] | 2/20 · %10 [%3–%30] | 19/33 · %58 [%41–%73] |
| Çölyak | Mac (Türkçe var) | **5/19** · %26 [%12–%49] | 0/19 [%0–%17] | 1/20 · %5 [%1–%24] | 19/33 · %58 [%41–%73] |
| Laktoz | iOS 18 (Türkçe yok) | **4/19** · %21 [%9–%43] | 0/19 [%0–%17] | 0/31 [%0–%11] | 16/31 · %52 [%35–%68] |
| Laktoz | Mac (Türkçe var) | **1/19** · %5 [%1–%25] | 0/19 [%0–%17] | 0/31 [%0–%11] | 13/31 · %42 [%26–%59] |

Aynı motor, modellerin yazdığı doğru metinle: çölyak 1/19, laktoz 0/19 kaçan. Yani kaybın çoğu **okumada**.
İki paket "laktozsuz" yazdığı ve kuralı olmadığı için laktozda sayılmadı. "Gereksiz uyarı" protokoldeki tanımdır (referanstan ağır sonuç); "glutensiz"
yazan temiz üründe "Doğrulanamadı" demek de buna girer.

## Kaçan her uyarının nedeni
Örnek verilmez: ölçüm kümesine bakarak kod ya da sözlük düzeltilmez.

| Durum · okuyucu | Okuma | Bölme | Sözlük | Kural |
|---|---:|---:|---:|---:|
| Çölyak · iOS 18 (5) | 2 | 2 | 1 | 0 |
| Çölyak · Mac (5) | 3 | 1 | 1 | 0 |
| Laktoz · iOS 18 (4) | 4 | 0 | 0 | 0 |
| Laktoz · Mac (1) | 1 | 0 | 0 | 0 |

- **Okuma:** içindekiler listesi hiç bulunamadı, metnin çoğu kayboldu ya da kritik kelimenin tek harfi bozuldu.
- **Bölme:** kritik kelime doğru okundu ama çevresindeki bozuk yazıyla tek ifade sayıldı.
- **Sözlük:** kelime doğru okundu, sözlükte karşılığı yok.

## Etiketleyicilerin uyumu
Fotoğraf ölçüme girer mi 60/60 (κ 1,00) · çölyak 54/54 (κ 1,00) · laktoz 54/54 (κ 1,00). Metinde 35 yerde ayrıştılar; bu yerler harf ölçümüne girmedi.
Altısı kritik kelime içeriyor ve bir kişiye sorulacak; hiçbiri yukarıdaki sonuç tablosunu değiştirmez.
60 fotoğrafın 6'sı elendi: 5'inde Türkçe içindekiler listesi yok, 1'i okunmuyor.

## Ayrı duran kümeler (başarı sayısı değildir)
| Küme | Çölyak kaçan, iOS · Mac | Laktoz kaçan, iOS · Mac |
|---|---|---|
| Sözlük büyütülürken metni görülmüş 21 OFF paketi | 3/12 · 3/12 | 8/16 · 5/16 |
| Geliştirmede kullanılan 10 paket | 1/6 · 0/6 | 1/6 · 0/6 |

Görülmüş kümede doğru metinle kaçan 0'dır; oradaki bütün kaçaklar okumadandır. Okuma kodu bu fotoğrafları görmediği için bu da gerçek bir okuma sorunudur.

## Neye dikkat
- **Az paket.** Aralıklar geniş: çölyakta gerçek kaçırma oranı %12 de olabilir %49 da. "%26" tek başına söylenmez.
- Fotoğrafları gönüllüler çekti; bir kısmı yan dönük, uzaktan ya da dar kırpılmış. Uygulamanın kamera yönlendirmesiyle çekilen fotoğraf daha iyi olabilir; ölçülmedi.
- Paketler kategori kotasıyla seçildi, markete oranlanmaz. Dökümde 13.622 Türkiye ürününün 10.139'u okunabilmişti.
- iOS 18 okuması 18.1 **simülatöründen**; gerçek telefonda bakılmadı. İki okuyucunun ayrıştırma sürümü de aynı olmayabilir (iOS `gece-butun`, Mac `9ab75c8`).
- Bu set artık bir kez kullanıldı. Düzeltmelerden sonraki sayı **yeni çekilecek** bir setten verilir.
- Ara bir tablo (#96 sürümü, 36 paket) daha önce görüldü; o sırada üç kaçan ifade kısa süre ortak notta açık kaldı. Ölçülen sürümde onlara bakılarak yapılmış bir değişiklik yok.

Yeniden üretmek: [etiketleme](../../eval/etiketleme/README.md). Etiketler, okumalar ve fotoğraflar (CC BY-SA, Open Food Facts) depoya girmez.
