# Mağazada etiket toplama (tek sayfa) — #21, #24

**Taslak, 27 Aralık 2026.** Amaç: programın hiç görmediği paketlerle ölçüm. Bu paketler okuma kodunu ya da sözlüğü düzeltmek için kullanılmaz.

## Önce izin
Fotoğraftan önce mağaza yöneticisine sorulur; "hayır" denirse çekilmez. Söylenecek: *"Üniversite bitirme projemiz için ürünlerin arkasındaki
içindekiler yazısını çekmek istiyoruz. İnsan, fiyat ve raf düzeni çekmeyeceğiz."* İzin veren mağaza, tarih ve görevin adı (kişi adı değil) yazılır.

## Kaç paket
Öneri **60 farklı paket**, kişi başı 20, en az 3 mağaza. Neden: ön kayıttaki öneri her durum için uyarı gerektiren en az 35 pakettir; 35 pakette hiç hata
çıkmasa bile gerçek hata %10'a kadar olabilir. Aynı ürünün başka gramajı ya da aynı içerikli başka aroması yeni paket sayılmaz.

| Raf (çocuğu çölyaklı ya da alerjik olan ailenin baktığı yerler) | Paket |
|---|---:|
| Bisküvi, gofret, kek, kraker | 14 |
| Çikolata, şekerleme | 8 |
| Kahvaltılık gevrek, bar, bebek ve çocuk atıştırmalığı | 8 |
| Süt ürünleri, sütlü tatlı, dondurma | 8 |
| Hazır çorba, sos, köfte harcı, dondurulmuş hamur işi | 8 |
| Cips, kuruyemiş | 6 |
| **"Glutensiz" ya da "laktozsuz" yazanlar** | 8 |

Toplarken say: buğday, arpa, çavdar ya da yulaflı en az 35 · sütlü en az 35 · ikisi de olmayan en az 10. Eksik kalırsa o raftan devam edilir.
Kolay okunan paketi seçme: raftan sırayla al, parlak ve buruşuk ambalajı atlama.

## Nasıl çekilir
- Paket başına **2 fotoğraf**, ikisi de gerçek kullanımdaki gibi: tek elde paket, mağaza ışığı, flaş yok. Birinciden sonra paketi bırakıp yeniden al.
- "İçindekiler"den listenin sonuna kadar, "içerebilir" cümlesi dahil kadrajda olsun. Kötü çıktı diye silme; yalnız liste kadraj dışındaysa yeniden çek.
- Telefon ayarı: kamera **konum kapalı** (fotoğrafa adres yazılmasın); iPhone'da Kamera → Biçimler → **En Uyumlu** (JPEG).
- Karede insan yüzü, fiyat etiketi, çalışan olmasın.

## Ne yazılır
Paket başına klasör: `p01/1.jpg`, `p01/2.jpg`. Ortak tabloya bir satır: paket no · marka ve ürün adı · gramaj · raf · mağaza kodu (`M1`) · tarih · telefon ve
iOS/Android sürümü · çeken kişi. İçindekiler metni **yazılmaz**; onu iki model sonra ayrı ayrı yazar ([etiketleme](etiketleme/README.md)).

## Karar bekleyen
- Saha fotoğrafları açık depoya girecek mi? Ambalaj görselinin hakkı üreticidedir. Karar verilene kadar depoya eklenmez, ortak klasörde durur.
- Mağaza listesi ve kim hangi mağazaya: `[..]`
