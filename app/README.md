# app/ — Expo mobil uygulama

Etiket metni → sağlık durumu seçimi → sonuç ve "Neden?" (karar belgesi K1, K10). Tasarım: `docs/tasarim/07-mobil-uygulama.md`,
sözleşme: `docs/tasarim/openapi.yaml` (yalnız okunur; uygulama tipleri ondan üretilir).

## Sürümler (27 Aralık 2026)

| Paket | Sürüm |
|---|---|
| expo | 54.0 (SDK 54) |
| expo-router | 6.0 |
| react / react-dom | 19.1.0 |
| react-native | 0.81.5 |
| typescript | 5.9 |
| jest / jest-expo | 29.7 / 54.0 |
| @testing-library/react-native | 13.3 |
| openapi-typescript (yalnız `gen:api`, kurulmaz) | 7.13.0 |

**Neden Expo 58 değil:** SDK 58 en az Xcode 26.4 ister. Ekipteki Mac'te Xcode 16.1 var ve onu destekleyen son sürüm SDK 54.
Xcode yükseltilince Expo da yükseltilir, `plugins/withoutInterfaceBuilder.js` kaldırılır.

Kilit dosyası `package-lock.json` commit'lidir; kurulum `npm ci`. Yeni paket `npx expo install <paket>` ile eklenir (SDK ile
uyumlu sürümü seçer).

## Çalıştırma

```bash
cd app && npm ci
npx expo run:ios              # iOS simülatörü; ilk seferde yerel projeyi üretir ve derler
```

Metin okuma kendi yerel modülümüzdür (`modules/label-ocr`), bu yüzden **Expo Go'da çalışmaz**; orada kamera "elle yaz" der.
`ios/` klasörü üretilir ve commit'lenmez. Simülatörde kamera yoktur: galeriden seçin ya da geliştirme derlemesindeki
"Örnek etiket" düğmesini kullanın. Simülatör ve derleme için yaklaşık 10 GB boş disk gerekir.

## iPhone'a kurma

Bir kez:
1. iPhone'u kabloyla bağlayın, telefonda "Bu bilgisayara güven" deyin.
2. Telefonda Ayarlar → Gizlilik ve Güvenlik → **Geliştirici Modu**'nu açın (telefon yeniden başlar).
3. Xcode → Settings → Accounts'ta Apple hesabınızı ekleyin. Ücretsiz hesap yeter.
4. `cd app && npm ci && npx expo prebuild -p ios`, sonra `open ios/NutriScan.xcworkspace`. NutriScan hedefinde
   Signing & Capabilities → **Team**: kendi adınız (Personal Team). "Bundle identifier kullanılamıyor" derse `app.json`'daki
   `ios.bundleIdentifier`'ı size özel yapın (ör. `com.<ad>.nutriscan`) ve bu adımı tekrarlayın.

Her kurulumda tek komut (servisin adresi derlemeye gömülür; servisi `demo_service.py 8000 --lan` ile açınca yazar):

```bash
cd app && EXPO_PUBLIC_API_URL=http://<mac-adresi>:8000 npx expo run:ios --device --configuration Release
```

`Release` önemlidir: uygulama Mac'e ve Metro'ya bağlı kalmadan açılır. İlk açılışta telefon "Güvenilmeyen Geliştirici" derse
Ayarlar → Genel → VPN ve Aygıt Yönetimi'nden hesabınıza güvenin.

**Ücretsiz hesap sınırı:** kurulan uygulama **7 gün** sonra açılmaz, aynı komutla yeniden kurulur. Demodan en çok bir iki gün
önce kurun. `npx expo prebuild --clean` Team seçimini siler; 4. adım tekrarlanır.

API seçimi `EXPO_PUBLIC_API_URL` ile (derlemede gömülür, değiştirince `expo start -c`):

| Değer | Davranış |
|---|---|
| boş / `mock` | Sahte API: `src/api/mock/*.json` (600 ms gecikme) |
| `mock:error` · `mock:empty` · `mock:slow` | Hata, boş liste / boş sonuç, 5 sn gecikme (ekran durumlarını görmek için) |
| `mock:results-empty` · `mock:results-error` | Durum listesi normal; analiz boş sonuç ya da ağ hatası döner (Sonuç ekranının halleri) |
| `mock:reviewed` | Test kural tablosuyla kaydedilmiş sonuç: dört etiketin hepsi (aşağıya bakın) |
| `http://…` · `https://…` | Gerçek servis, ör. `http://localhost:8000` (düz HTTP yalnız loopback ve özel ağ adresine) |

Tanınmayan değer uygulamayı başlatırken hata verir; sessizce sahte API'ye düşülmez.

`EXPO_PUBLIC_TEST_RULES=1` sonuç ekranına "Test kural tablosu… ürün sonucu değildir" bandını koyar; yalnız aşağıdaki demo
servisiyle birlikte kullanılır (`0` ya da boş: bant yok; başka değer: başlangıçta hata).

## Gerçek servisle çalıştırma (simülatör)

İki yol var; ikisinde de uygulama sunucudan gelen yanıtı sözleşmeye (`openapi.yaml`) ve isteğe göre denetler: bir durum
eksik, fazla ya da biçim bozuksa sonuç gösterilmez, "Sunucudan beklenmeyen bir yanıt geldi" hatası çıkar.

**1. Ürün modu (bugünkü gerçek):** bilgi tabanında henüz iki kişinin incelediği etkin kural olmadığı için (kırmızı çizgi 1)
her durum **Doğrulanamadı** döner. Bu bir hata değil, servisin bugünkü dürüst cevabıdır.

```bash
cd service && ../.venv/bin/uvicorn nutriscan.api.main:app --port 8000 --no-access-log
cd app && EXPO_PUBLIC_API_URL=http://localhost:8000 npx expo start -c --ios
```

**2. Demo: test kural tablosu.** Dört etiketi ağ üzerinden göstermek için servis kendi koduyla (`create_app`), test fikstür
tablosu (`tests/fixtures/kurallar.csv`) iki test gözden geçireniyle "etkin" sayılarak açılır (`tests/api_fixtures.py` ile
aynı yol). **Ürün sonucu değildir**; uygulamada bant görünür.

```bash
.venv/bin/python app/scripts/demo_service.py 8000
cd app && EXPO_PUBLIC_API_URL=http://localhost:8000 EXPO_PUBLIC_TEST_RULES=1 npx expo start -c --ios
```

iOS simülatörü Mac'teki `localhost`'a doğrudan ulaşır. Gerçek telefonda Mac'in yerel ağ adresi (ör. `http://192.168.1.5:8000`)
kullanılır ve servis `--host 0.0.0.0` ile açılmalıdır (demo betiği yalnız loopback dinler).

Hata hallerini görmek için: servisi kapatmak → "Sunucuya ulaşılamadı"; `NUTRISCAN_RATE_LIMIT_PER_MINUTE=1` ile ikinci analiz →
429 ve geri sayımlı "Tekrar dene"; 8000 karakterden uzun metin uygulamada zaten engellenir.

## Kontroller

```bash
cd app && npx tsc --noEmit && npx jest
```

## API tipleri

`src/api/schema.d.ts` üretilmiştir, elle düzenlenmez:

```bash
cd app && npm run gen:api
```

CI tipleri yeniden üretir ve fark varsa kırılır: sözleşme değişip tipler güncellenmezse PR geçmez.

## Sahte API fikstürleri

`src/api/mock/conditions.json` ve `analysis.json`, `main`'deki servisin (`create_app()`, FastAPI TestClient) gerçek yanıtlarıdır
(`openapi.yaml`'daki istek örneğiyle: çölyak + diyabet). Bilgi tabanında henüz etkin kural olmadığı için (kırmızı çizgi 1) bütün
durumlarda `active_rules = 0` ve sonuçlar `UNVERIFIED`'dır; bu bir hata değil, servisin bugünkü gerçeğidir. Kurallar
etkinleştikçe fikstür aynı yolla yenilenir.

`src/api/mock/analysis-reviewed.json` (`mock:reviewed`) **ürün sonucu değildir**: servisin kendi kodu (`create_app()`), test
fikstür tablosu (`tests/fixtures/kurallar.csv`) iki test gözden geçireniyle "etkin" işaretlenerek (`tests/api_fixtures.py`
ile aynı yol) çalıştırılır. Amacı dört sonuç etiketini (Uygun değil · Dikkat · Engel bulunmadı · Doğrulanamadı) ve
`missing_inputs` durumunu ekranda göstermek ve test etmektir. Yeniden kaydetmek için depo kökünden:

```bash
.venv/bin/python app/scripts/record_reviewed_fixture.py
```

## Klasörler

```
app/                expo-router rotaları (ince; yalnız ekranı çağırır)
src/api/            ApiClient arayüzü, HTTP istemcisi, sahte istemci, üretilmiş tipler
src/i18n/tr.json    bütün arayüz metinleri; forbidden.ts yasak sözcük taraması (kırmızı çizgi 2)
src/features/       profil, düzeltme, sonuç, gerekçe, bilgilendirme ve ayarlar ekranları ile görünüm modelleri
src/state/          bellekteki oturum ve cihazdaki profil ile bilgilendirme onayı (expo-secure-store)
modules/label-ocr/  Apple Vision ile etiket okuma (Swift); `scripts/read-label.sh` aynı kodu Mac'te fotoğraflara uygular
src/features/scan/  kamera, okunan satırların içindekiler metnine çevrilmesi, kelimenin fotoğraftaki yeri
src/theme/          renk jetonları (açık/koyu), boşluk, yazı ölçeği
__tests__/          Jest + React Native Testing Library
```

### Tasarım v2

İlk açılışta bilgilendirme onayı cihazda kaydedilir. Ayarlar'dan metin yeniden okunabilir. Verileri silme işlemi onaylandıktan sonra cihazdaki profil ve bilgilendirme onayı ile bellekteki etiket ve sonuç kaldırılır.

Düzeltme ekranı seçili durumların ortak besin alanlarını açar. Sonuçtan bir besin değeri istendiğinde yalnız istenen besin alanı açık ve odakta gelir. İki veya daha fazla sonuç aynı ilk nedenle Doğrulanamadı ise tek kart gösterilir. Toplu kartın gerekçe bağlantısı her durumun kapsamına ve varsa kaynağına erişim verir.

**Güncellenen testlerin gerekçeleri**

| Dosya | Gerekçe |
|---|---|
| `ProfileScreen.test.tsx` | Eylemin metni her seçim durumunda sayacı doğruluyor. Kuralsız satırlar için kısa etiket sayısı, tek üst uyarı ve seçilebilirlik denetleniyor. Besin çipleri birimsiz adlarla doğrulanıyor. |
| `ReviewScreen.test.tsx` | Form testleri seçili durum kataloğunu kullanıyor. İsteğe bağlı alanlar açıldıktan sonra eski hata kontrolleri çalışıyor. Boş metin için nötr açıklama, istenen besin alanına özel odak ve düzenlenebilir tanınmayan ifade çipi doğrulanıyor. |
| `ResultsScreen.test.tsx` | Kart sırası erişilebilir durum bilgisinden okunuyor. Kapsamın kartlarda tekrar etmediği ve her durumun gerekçesinde göründüğü doğrulanıyor. Eksik besin eylemi ilgili alanın adını taşıyor. 413 dönüşü metin odağını denetliyor. |
| `resultsModel.test.ts` | Kart cümlesi ve eylemi birlikte doğrulanıyor. Ortak kart, farklı nedenler ve eylem seçimi eski açıklama bandının yerini alıyor. Eksik ad ve gösterilemeyen ayrıntı için sabit metin, kapsam için gerekçe görünümü, 413 için metin odağı denetleniyor. |
| `WhyScreen.test.tsx` | Bölüm sırası, okunur kaynak başlığı, kural meta satırı, ekip etiketi ve belirsizliğin sabit açıklaması doğrulanıyor. Araştırma kaydı kapalı başlıyor ve açıldığında görünür. |
| `whyModel.test.ts` | Rozetin enum'a bağlılığı, okunur kaynak başlığı, bölümün isteğe bağlı oluşu, kaynak sırası ve her kuralın izi denetleniyor. Belirsizlik ve engellenen ayrıntılar için gösterilen cümleler ile besin ve kapsam bilgisi yeni yerinde doğrulanıyor. |

`DesignV2.test.tsx` açık ve koyu rozetlerin kontrastını hesaplar ve kayıtlı örneklerle ham motor dizgesi taraması yapar. `SettingsFlow.test.tsx` yerel onay ve silme akışını, sonuçtan düzeltmeye dönüşü ve işlenen ekranlardaki dokunma hedeflerini denetler.
