# Arayüz prototipi

Uygulamanın görünüm ve akış için tek kaynağı. Tarayıcıda açılır, derleme gerektirmez:

```bash
python3 -m http.server 8792 --directory docs/prototip
```

Sonra `http://localhost:8792`. Üç sayfa var: **Prototip** (tıklanır telefon), **Tüm ekranlar** (hangisi demoda yazar),
**Tasarım rehberi** (yap / yapma).

| Dosya | İçinde ne var |
|---|---|
| `tel.css`, `ev.css` | Renk, yazı, boşluk ve bileşen ölçüleri. Uygulamadaki `theme` bunlardan çıkar |
| `app.js` | İlk açılış, kamera, sonuç, neden, ayarlar ve hata ekranları; simge çizimleri |
| `ev.js` | Dolap, Defter, Aile, kart, liste |
| `olay.js` | Dokunma ve geçişler |
| `motor.js` | Kural mantığının **sadeleştirilmiş taklidi**. Uygulamaya taşınmaz, gerçek sonuç servisten gelir |
| `etiket.js` | Örnek etiketler. Buradaki konumlar elle yazıldı, uygulamada metin okumadan gelir |

Uygulamaya geçirirken bire bir HTML/CSS çevirisi beklenmez; yerel bileşenler, dinamik yazı boyutu ve ekran okuyucu önceliklidir.
Ürün ön yüzleri, raf fotoğrafı ve çizimler yapay zekâyla üretildi; kuruyemiş, gofret ve yoğurdun arka yüzleri ekibin fotoğraflarıdır.

## Prototipten sonra eklenenler
- **Bugün baktıkların:** Dolap'ın en üstünde, Dolap'a konmamış taramalar. Kamerada "3 ürüne baktın" yazar.
- **Besin tablosunu çek:** Eksik sayıyı paketin öteki yüzünden okur, "Tamam" denince sayılır.
- **Üzerine yazmadan önce soru:** aynı ürün ikinci kez konurken ya da dolaptaki ürüne yeniden bakınca. Kendi kaydını düzelten kişiye sorulmaz.
- **Sıra:** seçim ekranında önce çölyak ve alerjiler. Sonuç "Uygun değil" ise okunamayan satır uyarısı sonucun altında durur.
