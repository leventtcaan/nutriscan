# Arayüz prototipi

> **28 Aralık 2026: görünümde uygulama prototipin önündedir.** Prototipteki el yazısı, ahşap raf, bant ve kalem işareti
> uygulamadan kaldırıldı. Akış ve metin için prototip hâlâ geçerli, görünüm için aşağıdaki kurallar.

## Görünüm kuralları
Kullanıcı bu tür uygulamaları zaten biliyor (Yuka, Fig, Olive, TaraGör). Alışkanlığını değiştirmeyiz, farkı içerikte kurarız.

- **Alt menü:** Ana sayfa, Geçmiş, ortada büyük **Tara**, Aile, Profil. Yerleri değişmez. İçerikler ve Ayarlar Profil'in içindedir.
- **Liste satırı:** solda sonuç simgesi, ortada ad, sonuç ve nedeni, sağda ok. Kırpılmış etiket fotoğrafı ürünü anlatmadığı için listede yoktur. Gri zemin üstünde beyaz gruplar.
- **Sonuç ekranı sırası:** ürün ve cevap tek kartta, evdekiler yan yana, öteki durumlar, içindekiler, besin değerleri, ayrıntılar. Her konu gri zeminde kendi
  beyaz kartındadır. Bandı yalnız "Uygun değil" ve "Dikkat" doldurur.
- **Kaynak bir kez:** ürünün nereden bilindiği içindekiler kartının altında tek satırdır ("Kaynak: ornek.com"). Yapay zekânın okuduğu, tarih, lisans ve etiketin kendi metni
  o satıra dokununca açılır; ekranın başka yerinde tekrar edilmez. İzin ilk kullanımda sorulur.
- **Renk:** yüzeyler nötr gri. Renk yalnız sonuçta, ana düğmede ve iki yerde lacivert zeminde: tanıtım ve ana sayfadaki büyük kart. Telefonun kendi yazı tipi kullanılır.
- **Tanıtım:** üç sayfa, her sayfada tek cümle ve bir canlandırma. "Geç" ile atlanır. Örnek paketin cevapları servisin o metne verdiği gerçek cevaplardır; kurallar değişirse yeniden bakılır.
- **İlk kurulum:** bir ekranda bir soru, üstte ilerleme çubuğu. Yaş, kilo, boy gibi sonuca girmeyen şey sorulmaz.
- **Rakiplerden bilerek almadığımız:** yeşil onay işareti, 0–100 puan, tanıtımdan sonra çıkan ödeme ekranı. "Engel bulunmadı", "güvenli" demek değildir (docs/tasarim/07 §4).

- **Besin halkası:** cevabın altındadır, cevabın rengini kullanmaz, evdeki birine "Uygun değil" varsa çizilmez (Ö-24).

> **29 Aralık 2026: uygulama [v4](v4/README.md) görünümüne geçti.** Ana sayfa, Geçmiş, Profil, karşılaştırma ve kayıtlı ürün sayfası için kaynak v4'tür.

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
- **Önce bulgu (28 Aralık):** sonuçta bulgusu olan durumlar tek tek, doğrulanamayanlar tek katlanır satırda durur ("7 durum doğrulanamadı"). En üstte her zaman en ağır
  sonuç vardır: "Engel bulunmadı", doğrulanamayan bir durumun üstüne çıkmaz. Fotoğrafta etiketin tam genişliği görünür, satırlar yarım kesilmez.
- **Şeker ya da tuz düşükse (28 Aralık):** diyabette şeker, tansiyonda tuz yasal "düşük" sınırının altındaysa ve başka eksik yoksa büyük yazı "Şeker düşük: 0 g" ya da
  "Tuz düşük: 0 g" olur. Sonuç değişmez: hemen altında "Doğrulanamadı" ve nedeni yazar.
- **Ön yüzden tanıma (29 Aralık):** kamera paketin ön yüzünü görünce ürünün resmi, adı ve evdekiler için bulgusu ("Elif · Uygun değil · süt") kartta çıkar. Kart kendiliğinden
  açılmaz: ad, hangi ürün olduğunun kanıtı değildir, dokunan kişi onaylar. Kart yalnız adın neredeyse tamamı okununca çıkar; başka pakete geçince değişir. Ürün tanınmazsa içindekiler eskisi gibi okunur.
- **Kartlı sonuç (29 Aralık):** cevabı belirleyen içerik üstte renkli satırdır, gerisi küçük etiketler hâlinde yan yana durur; parantez içleri "Hepsini göster"dedir. Katkı ve
  içerik sayısı başlığın yanındadır, okunamayan kelime varsa "0 katkı" yazılmaz. Kayıtlı ürün "Uygun değil" ise ana düğme "Sıradaki ürün"dür, arkasını çekmek yanında kalır.
- **"Doğrulanamadı" yerine elde olan bilgi (29 Aralık):** büyük yazı "Süt listede yok", "Şeker değeri eksik", "Süt olabilir" ya da "Liste tam çözülemedi" olur; hemen altında
  "Doğrulanamadı" yazar. "Listede yok"un simgesi soru işareti değil liste, rengi aynı gridir; yeşil kullanılmaz. Listelerde kısa hâli "Listede yok"tur.
- **Geri gidiş (29 Aralık):** kapatmak ve geri gitmek ekranın açıldığı yere döner (geçmiş, kayıtlı ürün, karşılaştırma); altta bir şey yoksa ana sayfaya. Kamera ve önceki ürünün
  sonucu geri giderken karşına çıkmaz. Sonuçtan açılan Aile sayfasında alt menü yerine geri düğmesi durur.
- **Aynı kart düzeni her yerde (29 Aralık):** "Neden?", kişi, misafirlik ve "Sonuçlar ne demek?" sayfaları da gri zemin üstünde beyaz karttır. Listelerde her neden kendi kişisiyle yazar
  ("Listede yok · Elif", altında "Tuz düşük: Kerem"). Anlaşılan kelime öbür içeriklerle birlikte durur, "Tanımadığım yazılar"da yalnız gerçekten çözülmeyen kalır.
- **Yalnız içindekiler (29 Aralık):** kayıtta paketin bütün arka yüzü varsa ekranda yalnız liste durur, uzunsa katlanır. Sonucu belirleyen kelime listenin
  dışındaysa altında "Paketin kalanında yazıyor: yumurta" görünür.
- **Ayarlar (29 Aralık):** açık/koyu/otomatik görünüm (yalnız uygulama için), kendiliğinden okuma, ön yüzden tanıma, ışık, kamera izni, ürün listesini yenileme, tanıtımı
  yeniden izleme.
- **Resimli listeler (29 Aralık):** Ürünler'de paketin resmi, köşesinde sonuç işareti vardır. Resimler Open Food Facts'ten gelir (CC BY-SA), ürün ekranında kaynağı yazar.
- **Profil ve Aile (31 Aralık):** kişi listesi yalnız Aile'dedir. Profil'de telefonun sahibi ve "Aileyi yönet" satırı (altında ötekilerin adları) durur.
- **Eksik sayı söylenir (31 Aralık):** ana sayfadaki kart ve Profil'deki dört sayı, cevap beklerken ya da alınamadığında bunu yazar; sıfır "bir şey çıkmadı" diye okunmaz.
  "Değerleri iyi" yerine "Çoğu değer düşük" yazar: yağ, doymuş yağ, şeker ve tuzdan en az üçü düşüktür.
- **Her sonucun nedeni yanında (28 Aralık):** listelerde ve kişi satırlarında sonucun altında hangi kelimeye dayandığı yazar. Adı olmayan ürüne ilk iki içeriği ad olur.
- **İçerikler (28 Aralık):** hastalık sekmeleri yerine tek liste; her durum kendi başlığında, kimin için olduğu altında. Bugün bakılanlar da sayılır.
- **Ayarlar (28 Aralık):** "Sonuçlar ne demek?" ve "Kaynaklar" eklendi. Kaynak listesini kural tablosuyla karşılaştıran bir test vardır (`app/__tests__/sources.test.ts`).
- **Fotoğraftaki barkod (28 Aralık):** galeriden seçilen ya da çekilen fotoğrafta da okunur. İçindekiler okunduysa sonuç ondan çıkar, barkod yalnız ürünün adını verir.
- **Addan uyarı (28 Aralık):** içindekileri kayıtlı olmayan üründe adının söylediği gıdaya bakılır ("Lor Peyniri" → süt). Yalnız uyarı verir, "Engel bulunmadı" veremez; ekranda ada göre bakıldığı yazar.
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
