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
| Listede yok (kalan kelimelere yapay zekâ baktı) | %44 |
| Kaynağı olabilecek bir madde var ("Süt olabilir") | %4 |
| Liste gerçekten açık kaldı | %19 |
| Metin hiç okunmamış | %3 |

Önceden son beş satırın hepsi tek yazıydı: "Doğrulanamadı". Açık kalan pay sütte %10, yer fıstığında %18 dolayında. Modelin cevabı her
koşuda biraz değiştiği için paylar 1–2 puan oynar.

**Neden "Engel bulunmadı" demiyoruz:** Etikette yazmaması üründe olmadığını kanıtlamaz (eser miktar, "içerebilir" uyarısının yazılmaması). Kurallar bu yüzden böyle
ve değişmedi. Değişen yalnız yazı: "Süt listede yok", altında "Doğrulanamadı".

## Kural sustuğunda "yok" demek yetmiyor
İncelemede çıktı: "beyaz çikolata" sözlükte tanınıyor, ama süt kuralı onu saymıyor; ekran "Süt listede yok" diyebiliyordu. Bu yüzden sözlükteki her kavramın hangi
alerjenden gelebileceği bir kez yapay zekâya çıkarıldı: `data/sozluk/olasi_kaynak.csv` (betik `data/uret_kaynak.py`; 5.442 kavramın 5.374'ü). Tablo yalnız bu yazıyı
engeller, sonucu değiştirmez. Kuralların yakaladığı kavramlardan yalnız 4'ünü (alerjen eşleşmesi olarak) atlıyor. Kurallarda eksik görünen adlar da buradan çıktı
(ör. karides aroması, ıstakoz aroması); bunlar kural önerisidir, iki kişi doğrulamadan etkinleşmez.
Neden yapıldığını söylemeyen 9 ada (jelatin, nişasta, lif…) kaynak elle eklendi. "Bitkisel yağ" ve "aroma" gibi adlar dışarıda bırakıldı: Ek-1'deki alerjenin etikette
ayrıca yazılması zorunludur, bu yazı da o kurala dayanır.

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
