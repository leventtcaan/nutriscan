# Arayüz prototipi

> **28 Aralık 2026: görünümde uygulama prototipin önündedir.** Prototipteki el yazısı, ahşap raf, bant ve kalem işareti
> uygulamadan kaldırıldı. Akış ve metin için prototip hâlâ geçerli, görünüm için aşağıdaki kurallar.

## Görünüm kuralları
Kullanıcı bu tür uygulamaları zaten biliyor (Yuka, Fig, Olive, TaraGör). Alışkanlığını değiştirmeyiz, farkı içerikte kurarız.

- **Alt menü:** Ürünler, İçerikler, ortada büyük **Tara**, Aile, Ayarlar. Yerleri değişmez.
- **Liste satırı:** solda küçük fotoğraf, ortada ad ve sonuç, sağda ok. Gri zemin üstünde beyaz gruplar.
- **Sonuç ekranı sırası:** ürün, cevap, evdeki herkes için bir satır, içindekiler, işlemler.
- **Renk:** yüzeyler nötr gri. Renk yalnız sonuçta, ana düğmede ve iki yerde lacivert zeminde: tanıtım ve boş ana ekrandaki büyük kart. Telefonun kendi yazı tipi kullanılır.
- **Tanıtım:** üç sayfa, her sayfada tek cümle ve bir canlandırma. "Geç" ile atlanır. Örnek paketin cevapları servisin o metne verdiği gerçek cevaplardır; kurallar değişirse yeniden bakılır.
- **İlk kurulum:** bir ekranda bir soru, üstte ilerleme çubuğu. Yaş, kilo, boy gibi sonuca girmeyen şey sorulmaz.
- **Rakiplerden bilerek almadığımız:** yeşil onay işareti, puan, tanıtımdan sonra çıkan ödeme ekranı. "Engel bulunmadı", "güvenli" demek değildir (docs/tasarim/07 §4).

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
- **Kendiliğinden okuma (28 Aralık):** kamera açıkken düğmeye basmak gerekmez. Barkodun kaydında bir bulgu varsa sonuç açılır, yoksa kamera içindekileri
  görene kadar sessizce okur. Düğme ve galeri yedek yoldur. Adı "glutensiz" gibi bir şey söyleyen ürünün kaydı kendiliğinden açılmaz, paketi okunur.
- **Sade sonuç (28 Aralık):** ekranda ürün, cevap ve tek işlem durur. Açıklama, sayılar ve kelimelerin anlamı "Ayrıntılar"ın altındadır. Okunan sayı için onay sorulmaz.
- **Android kamera:** kamera ve galeri cihaz içi ML Kit okuyucusunu kullanır. Okuma tamamlandı iddiası verilmez; çekim, metin düzeltme ve elle yazma yolları korunur.
- **Bugün baktıkların:** Dolap'ın en üstünde, Dolap'a konmamış taramalar. Kamerada "3 ürüne baktın" yazar.
- **Besin tablosunu çek:** Eksik sayıyı paketin öteki yüzünden okur, "Tamam" denince sayılır.
- **Üzerine yazmadan önce soru:** aynı ürün ikinci kez konurken ya da dolaptaki ürüne yeniden bakınca. Kendi kaydını düzelten kişiye sorulmaz.
- **Sıra:** seçim ekranında önce çölyak ve alerjiler. Sonuç "Uygun değil" ise okunamayan satır uyarısı sonucun altında durur.
- **Seçim ekranı iki soruya ayrıldı:** "İçinde var mı?" (çölyak, gıda alerjisi, laktoz, sülfit) ve "Ne kadar var?" (diyabet, tansiyon, böbrek, fenilketonüri). Bütün kutular eşit; alerjiler kendi çerçevesinde açılır.
- **Kart başka dilde:** yedi dil. Karşıdaki kişi kendi dilinde Evet / Hayır / Bilmiyorum der, cevap Türkçe görünür. Uygulama bu cevabı sonuca çevirmez. Bir dil ancak AB 1169/2011 Ek II'nin o dildeki listesi varsa eklenir; `reviewed`, ana dili konuşan biri okuyunca açılır.
- **Misafirliğe gidiyorum:** kişi sayfasında. Ev sahibinde uygulama varsa süreli bir kod (yan yana okutulur ya da resim olarak gider), yoksa hazır mesaj. Kod kendi içinde taşır, sunucu yoktur.
- **Misafir ekle:** Aile'de. Kamera ya da resimden okur, eklemeden önce sorar, süre dolunca siler. Eski kod yenisinin yerine geçmez; tanınmayan hassasiyet varsa eklemez.
- **Cevabı ne netleştirir?:** Neden? ekranında, sonuç "Doğrulanamadı" ise. Satırlarını motor hesaplar, kullanıcıya iş vermez.
- **Fotoğrafı atana cevap yaz:** sonuç ekranında. En ağır sonuca göre yazar, "Alıyoruz" rafından öneri koyar, kullanıcı değiştirip yollar.
- **Etiketteki kelimeler:** sonuç "Doğrulanamadı" ise ve sözlükte olmayan kelime varsa kendiliğinden çevrilir; sonuç değişmez (K11). Anlamsız çıkan kelime yanlış okunmuştur: "Tekrar çek" önerilir, "bilmiyorum" denmez.
- **Ürünü tanıma:** kamera barkodu görünce ürünü altta kart olarak gösterir, kendiliğinden açmaz. Arkası yerine önü çekilirse "Bu mu?" diye en çok üç ürün sorar. Kayıtlı içindekilerle gelen sonuçta kaynak ve tarih yazar, ana düğme "Arkasını çek" olur.
