# "Doğrulanamadı" ne kadar çıkıyor, neden (29 Aralık 2026)

**Soru:** Bu kadar çok "Doğrulanamadı" çıkıyorsa veri mi eksik?
**Cevap:** Çoğunda hayır. Etiket okunmuş, aranan madde listede çıkmamış oluyor; ekran bunu "bilmiyoruz" gibi gösteriyordu.

## Daha önce neyi ölçmüştük
[olcum-1](olcum-1.md) kelimeleri tanıma ve uyarı kaçırma oranını ölçtü. "Kullanıcı kaç kez işe yarar bir cevap alıyor" ayrıca
ölçülmemişti. Orada da 33 pakette çölyakta "Doğrulanamadı" %58'di; bu bir uyarı işaretiydi.

## Ölçüm
Open Food Facts'in Türkiye kayıtlarından seçilen 400 içindekiler metni × 14 durum (12 alerjen durumu ile çölyak ve sülfit). Taslak kurallar açık.

| Sonuç | Pay |
|---|---|
| Uyarı ya da kesin cevap | %10 |
| Listede yok (sözlük bütün kelimeleri tanıdı) | %20 |
| Listede yok (kalan kelimelere yapay zekâ baktı) | %45 |
| Liste gerçekten açık kaldı | %21 |
| Metin hiç okunmamış | %3 |

Önceden son dört satırın hepsi tek yazıydı: "Doğrulanamadı". Açık kalan pay çölyakta %14, sütte %13, yer fıstığında %22.

**Neden "Engel bulunmadı" demiyoruz:** Etikette yazmaması üründe olmadığını kanıtlamaz (eser miktar, "içerebilir" uyarısının yazılmaması). Kurallar bu yüzden böyle
ve değişmedi. Değişen yalnız yazı: "Süt listede yok", altında "Doğrulanamadı".

## Yapay zekâ bir alerjeni kaçırıyor mu
Model yalnız kelimeyi görür ve hangi alerjen kaynağından gelebileceğini söyler. Cevabı bilinen kelimelerle denendi:

| Küme | Alerjen eşleşmesi | Kaçan | Sustu |
|---|---|---|---|
| 933 temiz yazım | 744 | 3 | 8 |
| 223 bozuk yazım | 226 | 1 | 189 |

Kaçanlar: iki balığın yumurtası "yumurta" sayılmadı (balık dendi), "honjozo" (pirinç içkisi) "soya" sayılmadı; bozuk olan da aynı balık yumurtası.
Alerjen içermeyen 200 kelimenin 37'sine fazladan kaynak yazdı; bu yalnız "olabilir" dedirtir, yani temkinli yöne yanılır.
Susulan kelimede "listede yok" yazılmaz.

## Sınırlar
- Sınav kelimeleri kendi sözlüğümüzden geldi. Sözlükte olmayan kelimelerde kaçırma oranı ayrıca elle etiketlenmiş bir kümeyle ölçülmeli.
- Metinler Open Food Facts'ten; kamerayla okunan metinde açık kalan pay daha yüksek olabilir.
- Diyabet, tansiyon, böbrek ve fenilketonüri bu tabloda yok: onlar listeye değil sayıya ya da başka bilgiye bağlı.
