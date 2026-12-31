# Yayın öncesi kontrol listesi

27 Aralık 2026'da resmî sayfalardan okundu. Göndermeden önce bir kez daha bakılmalı; Apple bu sayfaları değiştirir.
✅ hazır · ⚠️ iş var · ⛔ yayını durdurur · ❓ insan ya da hukukçu kararı

## Yayını durduranlar
| | Ne | Bugün | Ne yapılmalı |
|---|---|---|---|
| ⛔ | **Onaylı kural** | Yalnız çölyak ve laktoz satırları etkin; öteki durumlar "Doğrulanamadı" | İki kişilik inceleme (PLAN › Kural onayı) |
| ⛔ | **Yapay zekâya gönderim** ([5.1.2](https://developer.apple.com/app-store/review/guidelines/): üçüncü taraf yapay zekâya veri için açık izin) | Fotoğraf izinle gidiyor. Ürün adı ve tanınmayan kelimeler **ayrıca sorulmadan** gidiyor | Tek bir açık izin ekranı ve Ayarlar'da hepsini kapatan bir seçenek |
| ⛔ | **Xcode 26 ve iOS 26 SDK** zorunlu ([28 Nisan 2026'dan beri](https://developer.apple.com/news/upcoming-requirements/)) | Mac'te Xcode 16.1 var; buradan mağazaya yükleme kabul edilmez | Ya Xcode yükseltilir ya da Expo'nun bulut derlemesi kullanılır: [SDK 54 orada Xcode 26 ile derlenir](https://expo.dev/changelog/sdk-54), [ücretsiz planda 15 iOS derlemesi](https://expo.dev/pricing) yazıyor. `plugins/withoutInterfaceBuilder` Xcode 16.1 içindi, önce kaldırılıp denenmeli |
| ⛔ | **Yayında çalışan servis** ([2.1](https://developer.apple.com/app-store/review/guidelines/): inceleme sırasında sunucu açık olmalı) | Yalnız bir Mac'te | `infra/yayin/` ve barındırma kararı |
| ⛔ | **Açık rıza.** Sağlık verisi özel niteliklidir ve açık rıza ya da kanundaki başka bir şart ister ([6698, madde 6](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6698.pdf)); "işleme" tanımı saklamadan yapılan işlemleri de kapsayacak kadar geniş (madde 3) | Uygulama rıza sormuyor | Hukukçuya sor; büyük olasılıkla ilk seçimden önce ayrı bir onay ekranı |
| ⛔ | Gizlilik politikası hem App Store Connect'te hem **uygulamanın içinde** bağlantı olmalı ([5.1.1](https://developer.apple.com/app-store/review/guidelines/)) | "Verilerim" ekranı var, bağlantı yok | Metin bir adreste yayımlanıp ekrana eklenir |
| ⛔ | Apple Developer üyeliği, [yılda 99 USD](https://developer.apple.com/programs/whats-included/) | Yok | Kişinin kararı. Akredite okullar için ücret muafiyeti başvurusu var |

## Sağlık içerikli uygulama
| | Kural | Durum |
|---|---|---|
| ✅ | Hekime danışmayı hatırlat ([1.4.1](https://developer.apple.com/app-store/review/guidelines/)) | "NutriScan hakkında" ve mağaza metninde var. Sonuç ekranında da görünmesi incelemeyi kolaylaştırır |
| ✅ | Doğruluk iddiası, veri ve yöntem ister (1.4.1) | İddia yok, isabet ölçülmedi |
| ✅ | Sağlık verisi reklam ya da veri madenciliği için kullanılamaz, iCloud'da saklanamaz (5.1.3) | Reklam yok; seçimler yalnız bu cihazın anahtar zincirinde (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) |
| ⚠️ | Aynı kural | Dolap dosyaları uygulamanın belge klasöründe, yani **iCloud yedeğine girebilir**. Ürün adı ve rafı sağlık bilgisi sayılır mı, hukukçuya sor; en temizi klasörü yedek dışı bırakmak |
| ❓ | [Tıbbi cihaz beyanı](https://developer.apple.com/help/app-store-connect/manage-app-information/declare-regulated-medical-device-status) | Kategori "Yiyecek ve İçecek" ve yalnız Türkiye'de yayımlanırsa beyan koşulu oluşmuyor görünüyor. Türk tıbbi cihaz mevzuatına **bakılmadı** |
| ❓ | [Yaş derecelendirmesi](https://developer.apple.com/help/app-store-connect/reference/age-ratings/): "Medical or Treatment Information" ve "Health or Wellness Topics" | Dürüst cevap: ikisinden en az biri "var". Seyrek mi sık mı olduğuna kişi karar verir; derecelendirme 9+ ile 16+ arasında değişir |

## Gizlilik etiketi cevapları
Apple "toplama"yı, verinin isteği anlık karşılamak için gerekenden **uzun süre** erişilebilir tutulması diye tanımlar; yalnız cihazda işlenen
ya da isteğe yanıt verilip atılan veri bildirilmez ([tanım](https://developer.apple.com/app-store/app-privacy-details/)).

**"Veri toplanmıyor" cevabı artık doğru değil.** Listemizde olmayan paketin fotoğrafı bir yapay zekâ hizmetine gidiyor ve o hizmet saklayabilir.
Önerilen bildirim: "Fotoğraflar" ve "Diğer kullanıcı içeriği" · uygulama işlevi · kimliğe bağlı değil · izleme için kullanılmıyor. Göndermeden
önce hizmetin güncel koşullarıyla karşılaştırılmalı.

| Veri | Uygulama gerçekten ne yapıyor? | Kod |
|---|---|---|
| Fotoğraf | Cihazda okunur. Tanınmayan paketinki izinle yapay zekâ hizmetine gider, bizde saklanmaz | `app/modules/label-ocr/`; `app/src/features/products/readUnknown.ts` |
| Ürün adı, tanınmayan kelimeler | Aynı hizmete gider, kişi bilgisi olmadan | `service/nutriscan/explain/lists.py`, `words.py` |
| Ad | Yalnız cihazda | `app/src/state/profileStorage.ts` |
| Durumlar, metin, sayılar | Gönderilir, yanıttan sonra tutulmaz, günlüğe yazılmaz | `service/nutriscan/api/app.py`; `tests/test_api.py` › `PrivacyTest` |
| IP adresi | Hız sınırı için birkaç dakika bellekte | `_RateLimiter` |
| Analiz, reklam, çökme kaydı | Böyle bir paket yok | `app/package.json` |

Sunucuda istek kaydı açılırsa ya da çökme ve kullanım ölçüm paketi eklenirse bildirim yeniden yazılmalıdır. IP'nin birkaç dakika tutulması Apple'ın "anlık" tanımına girer mi sorusu ❓ açık; şüphede kalınırsa
"Diğer veriler · uygulama işlevi · kimliğe bağlı değil" diye bildirmek en dürüst yoldur.

⚠️ [Gizlilik bildirimi dosyası](https://docs.expo.dev/guides/apple-privacy/) (`PrivacyInfo.xcprivacy`): bugün üretilen iOS projesinde yok. Bazı sistem
çağrıları için neden yazmak [zorunlu](https://developer.apple.com/news/upcoming-requirements/); Expo bunu `app.json` › `ios.privacyManifests` ile
yapıyor. Hangi nedenlerin gerektiği ilk yüklemede Apple'ın e-postasıyla kesinleşir.

## Üçüncü taraf veri ve lisans
| | Kaynak | Bugün | Gerekli |
|---|---|---|---|
| ⛔ | Open Food Facts taksonomisi (sözlüğün kökü), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) | Uygulamada **atıf yok** | Ürün sonuçları herkese açılınca "bu bilgiyi şu veritabanından aldık, ODbL ile sunulur" bildirimi (4.3) ve bağlantı. Önerilen metin aşağıda |
| ⚠️ | Aynı kaynak, türetilmiş veritabanı | `data/sozluk/` depoda açık, ama lisansı yazmıyor | 4.4 ve 4.6: türetilmiş veritabanı ODbL ile paylaşılmalı. `data/sozluk/` için lisans notu eklenmeli |
| ❓ | [Open Food Facts koşulları](https://world.openfoodfacts.org/terms-of-use) | Verinin **tıbbi amaçla kullanılmaması** uyarısı var | Sözlük yalnız ad eşlemede kullanılıyor, sonucu kural tablosu veriyor. Yine de OFF'a ya da hukukçuya sorulmalı |
| ⚠️ | Kılavuz ve yönetmelikler | `data/kaynaklar.csv`'de çoğu `arastirma_kullanimi` | Alıntı değil kendi cümlemiz ve bağlantı; ürünleşme için her satıra yeniden bakılmalı |
| ⚠️ | Projenin kendi lisansı | Depo herkese açık, lisans dosyası yok | Ekip kararı |

**"Hakkında" sayfası için önerilen metin:**
> Madde adlarının bir bölümü Open Food Facts veritabanından alınmıştır (openfoodfacts.org) ve Open Database License (ODbL) ile sunulur.
> Eşanlamlılar ve kurallar ekibimiz tarafından eklenmiştir.

## Gönderim ayrıntıları
- ⚠️ `ios.bundleIdentifier` `com.nutriscan.app`: alınabilir mi bakılmadı, sonradan değiştirilemez gibi düşünülmeli.
- ⚠️ Yerel ağ izni metni (`NSLocalNetworkUsageDescription`) yalnız demo içindi; yayın sürümünden çıkarılmalı.
- ⚠️ `EXPO_PUBLIC_TEST_RULES` yayın derlemesinde kapalı, `EXPO_PUBLIC_API_URL` `https://` olmalı.
- ✅ Şifreleme: yalnız işletim sisteminin HTTPS'i kullanılıyor; [belge gerekmiyor](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption/).
- ✅ Hesap yok, bu yüzden demo hesabı ve uygulama içi hesap silme gerekmiyor.
- İnceleme notuna yazılacak: "Hesap gerekmez. Ekteki örnek etiketi galeriden seçerek deneyebilirsiniz."
