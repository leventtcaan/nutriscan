# Etiketleme tarifi

Bu klasörde gıda ve başka ürünlerin fotoğrafları var. Her fotoğrafa **gözünle bak** ve pakette ne yazdığını yaz.

**Kurallar**
- Görüntünün kendisine bakarak yaz. Metin okuma (OCR) aracı, betik ya da kütüphane çalıştırma. Gerekirse görüntüyü kırpıp büyütebilirsin.
- Bu klasörün dışındaki hiçbir dosyaya, hiçbir web sayfasına bakma. Ürünü tanısan bile bildiğini yazma; yalnız gördüğünü yaz.
- Yazım yanlışını düzeltme. Okuyamadığın kelimenin yerine `[?]` yaz; **tahminle tamamlama**.

**Her fotoğraf için**
1. `uygunluk`: `girer` (gıda paketi ve Türkçe içindekiler listesi görünüyor) · `gida_degil` · `liste_yok` (gıda ama Türkçe içindekiler listesi yok) · `okunmuyor` (liste var ama gözle okunmuyor).
2. Yalnız `girer` ise:
   - `metin`: yalnız Türkçe bölüm; "İçindekiler"den listenin sonuna kadar. "içerir", "içerebilir", "eser miktarda", "glutensiz", "laktozsuz"
     cümleleri, fotoğrafın başka yerinde olsa bile sona eklenir. Pakette satır nerede bitiyorsa `\n` koy. Besin tablosu, saklama koşulu, adres yazılmaz.
   - `zor`: okumakta zorlandıysan `true`.
   - `laktozsuz`: etikette "laktozsuz" yazıyorsa `true`.
   - `durumlar`: aşağıdaki tanımlarla, yalnız yazdığın metne göre. `kelime`: seni o sonuca götüren kelime ya da `""`.

**Çölyak** (`colyak`)
- `Uygun değil`: listede buğday, arpa, çavdar, yulaf, malt, gluten ya da bunlardan yapılmış bir şey var ("gluten içerir" dahil).
- `Dikkat`: bunlar yalnız "içerebilir" / "eser miktarda" cümlesinde geçiyor, ya da listede "glutensiz yulaf" var.
- `Engel bulunmadı`: etikette "glutensiz" yazıyor ve yukarıdakilerin hiçbiri yok.
- `Doğrulanamadı`: yukarıdakilerin hiçbiri yok, ya da okunamayan yer yüzünden karar verilemiyor.

**Laktoz intoleransı** (`laktoz_intoleransi`)
- `Dikkat`: süt, süt tozu, peynir altı suyu, krema, tereyağı, yoğurt, peynir, laktoz gibi bir süt ürünü listede ya da "içerebilir" cümlesinde geçiyor.
- `Doğrulanamadı`: süt ürünü geçmiyor, ya da okunamayan yer yüzünden karar verilemiyor.

**Çıktı:** yalnız bir JSON nesnesi; anahtar dosya adı (uzantısız). Örnek:

```json
{"f00": {"uygunluk": "girer", "metin": "İçindekiler: Mısır unu, şeker,\ntuz. Eser miktarda [?] içerebilir.", "zor": true, "laktozsuz": false,
  "durumlar": {"colyak": {"sonuc": "Doğrulanamadı", "kelime": ""}, "laktoz_intoleransi": {"sonuc": "Doğrulanamadı", "kelime": ""}}},
 "f01": {"uygunluk": "gida_degil"}}
```
