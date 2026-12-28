# Prototip v4: ürün gibi görünen NutriScan

> **KABUL, 29 Aralık 2026 (Levent).** Uygulama aynı gün geçti; bildirim ve Plus dışındaki adımlar bitti.

`index.html` çift tıklayınca açılır, internet istemez. Değişiklik `kaynak.html`'de yapılır, `python3 docs/prototip/v4/yap.py` görselleri gömer.
Telefonun yanındaki düğmeler tema, skor seçeneği, geçmiş kararı, boş durum ve kameradaki ürünü değiştirir. **Ürünler ve besin değerlerinin çoğu örnektir**;
sonuçlar elle yazıldı, gerçek sonucu servis verir. Düzenle, Kişi ekle, Kartım, İçerikler ve Elle yaz bugünkü hâliyle kalacağı için burada yalnız yeri var.

## Alınan kararlar (29 Aralık 2026, Levent)
1. **Skor:** besin halkası. "Uygun değil" varsa hiçbir yerde çizilmez.
2. **Geçmiş:** ilk taramadan sonra bir kez sorulur, seçim Ayarlar'da durur. Saklanan geçmiş yalnız telefondadır.
3. **Alt menü:** Ana sayfa · Geçmiş · Tara · Aile · Profil. İçerikler ve Ayarlar, Profil'in içindedir.
4. **Favori:** kalp, "Alıyoruz" rafının yerine geçer. "Almıyoruz" işareti ürün ekranında kalır (prototipte çizilmedi).
5. **Plus:** benzer ürün önerileri, aylık özet ve saklanan karşılaştırmalar. Tarama ve uyarılar hep ücretsizdir. Fiyat ve zaman açık.

Ürün davranışını değiştirenler [karar önerilerinde](../../tasarim/12-karar-onerileri.md) Ö-24…Ö-26.

## Rakip: üç sorunun cevabı
NeYedin 1.0.12 (derleme 89), telefondaki paketin gömülü metinleri okundu; sunucusuna istek atılmadı. Sunucuda çalışan kod görülemez.

### a) Skor nasıl hesaplanıyor?
**Kısmen bulundu.** Yalnız yapay zekânın verdiği bir sayı gibi görünmüyor: üretici bunun kendi motoru olduğunu söylüyor, hesap sunucudan geliyor gibi duruyor.

| Ne biliyoruz | Paketteki kanıt |
|---|---|
| Kendi motoru olduğunu yazıyor | "Puanı NeYedin'in kendi geliştirdiği puanlama motoru veriyor." |
| Etiketi yapay zekâ okuyor | "Her tarama, etiketi okuyan bir yapay zekâ modeline ödeme yapmamız demek" |
| Bir başlangıç puanı, artılar, eksiler ve üst sınırlar var | `taban`, `malzemeCezasi`, `tavanSebebi`; "Ultra işlenmiş ürünler bu tavanın üstüne çıkamıyor." |
| İki ayrı sayı var: ürün ve kişi | `overallScore`, `personalScore`; "ÜRÜN PUANI", "SANA UYGUNLUK" |
| Telefon sonucu sunucudan alıyor | `/api/neyedin/analyze`; `scoreBreakdown` |
| Süzgeç sınırları | "60 ve üzeri" iyi, "45–59" orta, "45'in altında" zayıf |

- **Bulunamadı:** ağırlıklar, formül, dayandığı yayımlanmış yöntem, "SANA UYGUNLUK" yüzdesinin hesabı, kişisel puanı motorun mu modelin mi verdiği.
- **Kendi içinde çelişki:** bir yerde "Puan mutlaktır", başka yerde ayrıntı puanları için "ürünün kendi kategorisine göre verilir" yazıyor.
- "90/100 Olağanüstü" ile "Sana uygun değil"in birlikte çıkması iki sayının ayrı durmasıyla uyumlu. Bu bizim çıkarımımız.

### b) Premium yalnız tarama sayısı mı?
**Hayır.** Sınırsız taramanın yanında şunlar var:

| Ne | Kanıt |
|---|---|
| Öneriler | "Profiline daha uygun alternatif ürün önerileri Premium üyelikte açılır." |
| Geçmiş süzgeçleri | "Geçmiş filtreleri premium üyelere açıktır." |
| Geçmiş ve karşılaştırma | "Sınırsız geçmiş", "Sınırsız karşılaştırma" |
| Deneme ve planlar | "3 gün ücretsiz dene"; "Haftalık", "Aylık", "Yıllık" |

İkinci ürünün karşılaştırma taraması ücretsiz: "kalan hakkından düşmez". Kaç ücretsiz tarama verildiği **bulunamadı**. Tarama hakkı bitince yeni ürünün uyarısı da alınamıyor (çıkarım).

### c) Geri getiren parçalar
| Parça | Kanıt |
|---|---|
| Günün bilgisi ve bildirimi | "Her gün kısa bir etiket bilgisi"; `/api/neyedin/daily-tip`, `gunlukBilgi` |
| Seri ve rekor | "Seri", "bugün taramaya başla", "yeni rekorun!" |
| Haftalık kart | "Bu Hafta", "ORT. SKOR", "EN İYİ BULDUĞUN" |
| Sonuçtan sonra ikinci iş | "Şimdi karşılaştır", hikâye ve gönderi olarak paylaşma |
| Hesap | "Geçmişin hesabında saklansın, telefon değişse de kalsın" |

Bildirimin saati ve haftalık özet bildirimi **bulunamadı**.

## Ne aldık, neyi bilerek almadık?
| Aldık | Bizdeki hâli |
|---|---|
| Üstte büyük tarama kartı | Kendi sözümüz ve görsellerimiz |
| Hafta ve en iyi kartı, süzgeç, gün gün liste | Süzgeçte dört sonuç da var; en iyi ürün, uyarısı olmayanlardan seçilir |
| Karşılaştırma | Önce kime uyar, sonra sayılar. "Uygun değil" varsa kazanan yazılmaz |
| Günün bilgisi | Her bilginin altında resmî kaynağı var; bildirim kapalı gelir |
| Plan ekranı | Ücretsiz kalanlar yazar, iptal Profil'de görünür |

**Almadık:** aynı ekranda yüksek puan ve "uygun değil" · tarama sınırı (uyarı da ücretli olur) · seri ve rekor (gereksiz tarama baskısı) · yaş, kilo, boy
soruları (sonuca girmiyor) · "Olağanüstü", "Riskli" gibi yargılar · tanıtımdan sonra ödeme ekranı · yıllık planı önceden seçmek.

**Öteki uygulamalar:** [Yuka](https://help.yuka.io/l/en/article/ijzgfvi1jq) puanı %60 besin, %30 katkı, %10 organik; değer eksikse
[puan vermiyor](https://help.yuka.io/l/en/article/erodqtx4nx-unrated-food-products). Kişisel gluten ve laktoz uyarısı [ücretli](https://help.yuka.io/l/en/article/dop80j54bb).
[Fig](https://foodisgood.com/support/what-do-the-green-yellow-and-red-colors-mean/) sayı yerine kişiye göre üç renk kullanıyor, ücretsiz taramayı
[ayda 5 ile sınırlıyor](https://foodisgood.com/support/is-the-fig-app-free-to-use/) (sayfa 2023 tarihli). [Spokin](https://apps.apple.com/us/app/id1201909035) mağaza sayfasında ücretli bir şey göstermiyor.
Uyarıları ücretsiz bırakmak gerçek bir fark.

## Skor seçenekleri
Üçü de prototipte çalışır. **Ortak kural:** seçili kişilerden biri için "Uygun değil" varsa skor hiçbir ekranda çizilmez; sayılar düz yazıyla kalır.
Skor cevabın altındadır, cevabın rengini kullanmaz, kişiye uygunluk demek değildir.

| | 1. Besin halkası (**seçilen**) | 2. A–E harfi | 3. Uyum sayacı |
|---|---|---|---|
| Örnek | Pirinç makarnası 4/4 | Pirinç makarnası B | "4 hassasiyetin 1'inde engel bulunmadı" |
| Dayanağı | [Birleşik Krallık ön yüz etiketi rehberi](https://assets.publishing.service.gov.uk/media/5a80cd03ed915d74e33fc7c5/FoP_Nutrition_labelling_UK_guidance.pdf), tablo 2 ve 3 | [Nutri-Score, Haziran 2024](https://www.blv.admin.ch/dam/de/sd-web/xemdwgNevqQT/faq-nutri-score-en.pdf), s. 27–32 | Kendi sonuçlarımız |
| Baktığı | Yağ, doymuş yağ, şeker, tuz | Enerji, doymuş yağ, şeker, tuz, protein, lif, sebze oranı | Seçili durumlar |
| Etikette hepsi var mı? | Evet, dördü de zorunlu | Hayır: lif isteğe bağlı, sebze oranı çoğu etikette yok | Evet |
| Veri eksikse | Parça kesik çizilir, ortada "?" ve "Tabloyu çek" | Harf çıkmaz. Lif yoksa 0 saymak **bizim varsayımımız** | "Doğrulanamadı" sayılmaz |
| Sorunu | "Kaç değer düşük" sayımı bizim özetimiz, rehberin puanı değil | Marka tescilli; uygulamada kullanım için [önceden başvuru](https://www.blv.admin.ch/dam/fr/sd-web/HGZNnGi-OQON/benutzerreglement-nutri-score-en.pdf) isteniyor | Bugün neredeyse hep 0 ya da 1 çıkar |

**Halkanın sınırları (100 g yiyecek):** yağ 3 / 17,5 · doymuş yağ 1,5 / 5 · şeker 5 / 22,5 · tuz 0,3 / 1,5 g. İlki "düşük" için en çok, ikincisinin üstü "yüksek".
İçeceğin tablosu ayrı. Rehber büyük porsiyonlarda ek bir "yüksek" sınırı da koyar; porsiyonu okumadığımız için uygulanmadı. Rehberin kendisi tek bir toplam puan vermez.

**Neden halka?**
- Şeker ve tuzun "düşük" sınırı bizim diyabet ve tansiyon kurallarımızla aynı (5 g şeker; 0,12 g sodyum = 0,3 g tuz). Biri düzelince öteki çelişmez.
- **Sayaç neden olmaz:** kural tablosunda "Engel bulunmadı" bugün yalnız çölyakta, "glutensiz" beyanıyla çıkıyor (CEL-03). Öteki durumlar en iyi hâlde
  "Doğrulanamadı". "%80 uygun" yazmak için bunları olumlu saymak gerekirdi; bu kırmızı çizgi 3'e aykırı.
- 0–100 puan önermiyoruz: harfi ya da halkayı yüzlüğe çevirmenin yayımlanmış bir yolu yok, sayı uydurmuş oluruz.

## NutriScan Plus
| Hep ücretsiz | Plus |
|---|---|
| Sınırsız tarama, bütün uyarılar ve nedenleri, evdeki herkes, geçmiş, arama, karşılaştırma, "rafta neye bak" rehberi | Benzer ürün önerileri, aylık özet, saklanan karşılaştırmalar |

- Bugün ücretsiz olan hiçbir şey ücretliye geçmez. Kart, sonuç uyarısının üstünde çıkmaz; ana sayfadaki kapatılabilir.
- Açılış yeri: Profil, ana sayfadaki kart ve kilitli bir özelliğe dokunmak.
- **Dikkat:** öneriler için veri bugün az ([ölçüm](../../arastirma/alisveris-rehberi.md): 328 bisküviden çölyak için 1 aday). Veri yetmeden satılmamalı.
- Satın alma App Store ve Play'in kendi ekranından geçer; aboneliğin hesapsız nasıl geri yükleneceği ayrıca tasarlanmalı.

## Günün bilgisi kaynakları
| Bilgi | Kaynak |
|---|---|
| İçindekiler çoktan aza sıralanır · alerjen adı farklı yazılır · tuz = sodyum × 2,5 | [Gıda Etiketleme Yönetmeliği](https://www.resmigazete.gov.tr/eskiler/2017/01/20170126M1-6.htm) madde 21, 24, 4 (29 Aralık'ta okundu; sonraki değişiklikleri ayrıca bakılmalı) |
| "Glutensiz" en çok 20 mg/kg | [Yönetmeliğin ekleri](https://www.resmigazete.gov.tr/eskiler/2017/01/20170126M1-6-1.pdf) Ek-16. Dosya taranmış resim olduğu için bu oturumda metni okunamadı; dayanak ekipçe onaylı CEL-03 |
| Günde 5 gramdan az tuz | [Dünya Sağlık Örgütü](https://www.who.int/news-room/fact-sheets/detail/sodium-reduction) (29 Aralık'ta okundu) |

## Uygulamaya geçiş
Her adım ayrı PR, her adımdan sonra uygulama çalışır. Kural motoru, API ve kayıtlı ürünler değişmez.

> **Durum:** 1–6 uygulamada. Günün bilgisi ana sayfada, bildirimi yok. 8 bekliyor. Karşılaştırmadaki "yalnız birinde olan" içerikler alınmadı: metni otomatik bölmek yanlış iddia doğurabilir.

1. **Ortak parçalar:** kart, bölüm başlığı, ürün satırı. Şimdiki ekranlar bunlarla aynı görünür.
2. **Ana sayfa:** yeni ekran, eldeki bugünkü ve kayıtlı ürünlerle dolar. Ürünler ekranı durur. *(Demoya yetişebilecek kısım 1 ve 2.)*
3. **Ürün ekranı:** büyük resim, cevap, kişiler; bugünkü "Üründe ne var?" kutuları halkaya döner. Hesap yalnız telefonda, testli tek fonksiyon.
4. **Geçmiş:** arama, süzgeç, gün gün liste, favori. "Alıyoruz" kayıtları favoriye taşınır, eski kayıt silinmeden önce denenir.
5. **Kalıcı geçmiş:** ilk taramadan sonra bir kez sorulur. Kapatınca favori olmayanlar gece silinir; sunucuya ve telefon yedeğine gitmez.
6. **Karşılaştırma**, sonra **Profil** ve alt menünün yeni sırası.
7. **Günün bilgisi:** uygulamanın içinde liste, telefonun kendi bildirimi, kapalı gelir.
8. **Plus:** en son, ürün verisi yettiğinde.

Ekranlar uygulamaya geçerken `docs/prototip/README.md`'deki üç kural değişir: alt menü sırası, "puan yok" ve rengin yalnız sonuçta olması.
