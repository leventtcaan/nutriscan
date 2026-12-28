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

iPhone'da metin okuma kendi Apple Vision modülümüzle, Android'de ML Kit ile cihazda yapılır. Her iki modül için de yerel geliştirme derlemesi gerekir. Önceki Cloud Vision denemesi artık uygulamanın parçası değildir.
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

`EXPO_PUBLIC_TEST_RULES=1` her sonuçta "Kurallar ekip onayında" yazısını gösterir; yalnız aşağıdaki demo
servisiyle birlikte kullanılır (`0` ya da boş: bant yok; başka değer: başlangıçta hata).

## Android'de cihaz içi ML Kit

Android ana kamera ve galeri akışı, `modules/label-ocr` içindeki paketlenmiş ML Kit Latin modelini kullanır.
Fotoğraf telefonda okunur (tek istisna: listemizde olmayan paketin fotoğrafı, izin verildiyse, `/v1/packs` ile okunur); analiz servisine okunan metin ve seçilen durumlar gönderilir. ML Kit ayrı
“algılandı ama okunamadı” bölgeleri vermediği için sonuç ekranı okumanın tam olduğunu iddia etmez.
Yerel modül bulunmayan Expo Go veya uyumsuz derlemede elle yazma yolu sunulur.

Ana uygulamanın yerel Android derlemesi için, JDK ve Android SDK ayarlandıktan sonra:

```powershell
cd app
npx expo prebuild --platform android --no-install
cd android
./gradlew.bat :app:assembleDebug -PreactNativeArchitectures=arm64-v8a
```

`app/android/app/build/outputs/apk/debug/app-debug.apk` dosyasını cihaza kurun. Geliştirme APK'sı Metro'ya
bağlıdır; sonuç akışı ayrıca demo servisine ihtiyaç duyar. USB ile aynı bilgisayarda çalışan servisleri kullanmak
için depo kökünde bir terminal:

```powershell
./.venv/Scripts/python.exe app/scripts/demo_service.py 8766
```

`app` içinde başka bir terminal:

```powershell
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8766'
$env:EXPO_PUBLIC_TEST_RULES = '1'
$env:EXPO_NO_DOTENV = '1'
npx expo start --localhost --port 8081 --clear
```

Android SDK'nın `adb` komutuyla `adb reverse tcp:8081 tcp:8081` ve `adb reverse tcp:8766 tcp:8766` kurulur;
APK `adb install -r android/app/build/outputs/apk/debug/app-debug.apk` ile kurulur. Bu yol `app` klasörüne göredir.
USB ayrılıp bağlanınca yönlendirmeler yeniden kurulmalıdır. Geliştirme derlemesinde bilgisayar ve Metro açık kalır.
Demo servisi yalnız okunan metni ve seçilen durumları işler; fotoğraf telefonda kalır. Taslak kurallar için mevcut
“Kurallar ekip onayında” açıklaması görünür; bu deneme A/B/C kabul kararı değildir.

Telefonda **NutriScan → Başla → kişi ve durum seçimi → Tara → kamera izni → Fotoğraf çek** yolu kullanılır.
Sonuç ekranındaki **“Yanlış mı okudum? Düzelt”** yolundan ayıklanan metin kontrol edilir. Gerçek telefon ölçüm
protokolü ve şimdiki A/B/C durumu [ML Kit ölçüm notunda](experiments/mlkit/README.md) tutulur.

## Gerçek servisle çalıştırma (simülatör)

İki yol var; ikisinde de uygulama sunucudan gelen yanıtı sözleşmeye (`openapi.yaml`) ve isteğe göre denetler: bir durum
eksik, fazla ya da biçim bozuksa sonuç gösterilmez, "Sunucudan beklenmeyen bir yanıt geldi" hatası çıkar.

**1. Ürün modu (bugünkü gerçek):** bilgi tabanında henüz iki kişinin incelediği etkin kural olmadığı için (kırmızı çizgi 1)
her durum **Doğrulanamadı** döner. Bu bir hata değil, servisin bugünkü dürüst cevabıdır.

```bash
cd service && ../.venv/bin/uvicorn nutriscan.api.main:app --port 8000 --no-access-log
cd app && EXPO_PUBLIC_API_URL=http://localhost:8000 npx expo start -c --ios
```

**2. Demo: taslak kurallar.** Servis aynı koddur; ürün tablosunun taslak satırları yalnız bellekte açılır. **Ürün sonucu
değildir**: her yanıt ve her sonuç ekranı "kurallar ekip onayında" der.

```bash
.venv/bin/python app/scripts/demo_service.py 8000          # simülatör için
.venv/bin/python app/scripts/demo_service.py 8000 --lan    # telefon için; yazılacak adresi basar
cd app && EXPO_PUBLIC_API_URL=http://localhost:8000 EXPO_PUBLIC_TEST_RULES=1 npx expo run:ios
```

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
src/features/       ekranlar ve görünüm modelleri
src/state/          bellekteki oturum ve cihazdaki kişi ile ilk açılış onayı (expo-secure-store)
modules/label-ocr/  cihaz içi etiket okuma: iOS Apple Vision (Swift), Android ML Kit (Kotlin)
src/features/scan/  kamera, okunan satırların içindekiler metnine çevrilmesi, kelimenin fotoğraftaki yeri
src/theme/          renk jetonları (açık/koyu), boşluk, yazı ölçeği
__tests__/          Jest + React Native Testing Library
```

## Ekranlar

Görünüm ve akış [docs/prototip](../docs/prototip/README.md)'ten gelir. Açılış: karşılama → kimin için → neye dikkat ediyor → Ana sayfa.

| Rota | Ekran |
|---|---|
| `/onboarding` · `/who` · `/profile` | Karşılama, kişi (ad yalnız telefonda), durum seçimi |
| `/family` · `/person/[id]` · `/who?add=1` | Aile, kişi sayfası, kişi ekleme |
| `/notebook` · `/notebook/[word]` | Defter: dolaptaki etiketlerde görülen kelimeler ve kelime sayfası |
| `/card/[id]` · `/list` | Gösterilecek kart (Türkçe/İngilizce, çevrimdışı), alışveriş listesini gönderme |
| `/` · `/history` · `/me` · `/compare` | Ana sayfa, Geçmiş (bakılan ve kaydedilen ürünler), Profil, iki ürünü karşılaştırma |
| `/pantry/[id]` · `/save` | Kaydedilen ürün, "Hangi listeye?" |
| `/scan` · `/review` | Kamera, okunan metin ya da elle yazma (`/review?new=1` boş başlar) |
| `/results` · `/results/[conditionId]` · `/value/[field]` | Sonuç, Neden?, eksik sayı |
| `/settings` · `/outcomes` · `/sources` · `/privacy` · `/about` | Ayarlar, sonuçların anlamı, kaynaklar, verilerim, hakkında |

Yedi kural kodda tek yerde durur:

- **Okunan sayı soru sorulmadan gönderilir** (`src/state/session.ts`). Miktar kuralları hiçbir zaman olumlu sonuç vermez: yanlış okunan sayı,
  hiç sayı göndermemeye göre sonucu hafifletemez. Değer "Ayrıntılar"da görünür ve oradan düzeltilir.
- **Kamera düğmesiz okur** (`src/features/scan/CameraScreen.tsx`): sessizce peş peşe çeker, etiketi bulunca sonucu açar. Barkodun kaydında bir
  bulgu varsa arkası çevrilmeden sonuç açılır.
- **Okunamayan satır varsa "Engel bulunmadı" görünmez.** Yanıt saklanmadan önce çevrilir (`withUnreadLines`), bütün ekranlar aynı şeyi okur.
- **Fotoğraf ve işaret aynı dikdörtgenden çizilir** (`src/features/results/photoFrame.ts`).
- **Aile için tek istek** (`src/state/people.ts`): herkesin durumları birleşip bir kez sorulur, yanıt telefonda kişiye bölünür. Ad gitmez.
- **Defter kelime listesi tutmaz** (`src/features/notebook/notebookModel.ts`): kelimeler servisin kurallara dayanak gösterdiği `mentions`'tan gelir.
- **Dolap sonuç saklamaz** (`src/features/pantry/pantryStore.ts`): metin, onaylı sayılar ve küçük fotoğraf durur, açınca yeniden sorulur.
  Kayıt sürüm numarası taşır; yeni liste önce ayrı dosyaya yazılır, sonra yer değiştirir.
- **Tarama özelliği `connectScan` ile bağlanır** (`src/features/results/photo.ts`); bağlanana kadar bellekteki eşi çalışır.

Simgeler prototipin SVG yollarından üretilmiş, tek renkli PNG'lerdir ve `tintColor` ile boyanır; ek yerel paket gerekmez.
