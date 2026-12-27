# NutriScan planı

Tek seferde yalnız **bir sonraki durağa** kadar plan yapılır. Durağa gelince birlikte bakılır, sonraki durak o zaman yazılır.
Bu sayfada olmayan bir işe başlanmaz; fikirler "Demodan sonra" listesine eklenir.

## Şimdiki durak: danışman demosu · en geç 31 Aralık 2026

**Göstereceğimiz tek hikâye:** gerçek bir paketi telefonla çekeriz, uygulama yazıyı okur, seçili kişi için sorun olan kelimeyi
paketin üstünde işaretler, nedenini ve kaynağını gösterir. Emin olmadığında bunu söyler.

| # | İş | Nerede | Durum |
|---|---|---|---|
| 1 | Etiket metni: satır sonu, "aspartam E951" gibi yazımlar, glutensiz yulaf | `service/`, `data/sozluk/` | [x] |
| 2 | Telefonda metin okuma ve kamera (#36) | `app/modules/`, `app/src/features/scan/`, `service/` | [x] |
| 3 | Ekranlar prototipteki hâline geçer | `app/` (2 numaranın dosyaları hariç) | [x] |
| 4 | Dolap'ın sade hâli: kaydet, iki raf, sil. Yalnız telefonda | `app/src/features/pantry/` | [x] |
| 5 | Demo kiti: tek komutla açılış, denenmiş paketler, yedek yol | `demo/` | [x] |

**Demoya eklenenler (27 Aralık, Levent):** Aile, kart, liste gönderme, Defter, alerjenler (taslak kurallarla).
**Demoda olmayacaklar:** ürün verisi ve benzer ürün önerisi, anlamsal arama, LLM açıklaması.

**Demo bitti sayılır:** üç gerçek paket telefonda baştan sona çalıştı · internet ya da okuma başarısız olursa elle yazma yolu
denendi · ekranda kuralların ekip onayında olduğu yazıyor.

## Kural onayı (demoyla birlikte yürür)
Bir kural satırı iki kişinin adı yazılmadan etkin olmaz (K6). Yazan kişi onaylayamaz. Bu adımı agent yapamaz.
- [ ] CEL-01…04 ve LAK-01…03: ikinci inceleme (#30)
- [ ] CEL-05 ve CEL-06: iki inceleme

## Demodan sonra (sıra demoda alınan geri bildirimle belirlenir)
Söz verilmiş iş değildir; konuşulacak adaylardır.
- **Doğruluk ölçümü:** mağazadan etiket, çift etiketleme, eşleme ve kural sınavı. Anlamsal aramayı açıp açmama kararı buna bağlı.
- **Ürün verisi ve "peki ne alayım?":** Open Food Facts ile başlar. PostgreSQL bu adımda gerçekten gerekli olur.
- **Aile ve Dolap'ın tamamı,** ardından Defter, kart ve liste.
- **Kapsam:** etikette bildirimi zorunlu alerjenler.
- **Android'de metin okuma:** Google Vision yolu kodda var, kapalı duruyor (K10: okuma telefonda). ML Kit aynı 20 fotoğrafta denenip karar verilir.

Dersin değişmeyen teslimleri: CSE 491 final raporu (#40) · CSE 492 deneyi, poster ve final.

## Kim neyle ilgileniyor
Levent: servis, kural motoru, uçtan uca bütünleştirme. Ozan: uygulama, eşleme. Hilal: kurallar, kaynaklar, senaryolar.
Başkasının başladığı işe dokunmadan önce ona yaz. Bir iş durağı bekletiyorsa issue'ya not düşülerek üstlenilir.
Demo durağındaki 1–5 numaralı işleri Levent üstlendi (27 Aralık).
