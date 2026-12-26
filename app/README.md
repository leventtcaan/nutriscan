# app/ — Expo mobil uygulama

Etiket metni → sağlık durumu seçimi → sonuç ve "Neden?" (karar belgesi K1, K10). Tasarım: `docs/tasarim/07-mobil-uygulama.md`,
sözleşme: `docs/tasarim/openapi.yaml` (yalnız okunur; uygulama tipleri ondan üretilir).

## Sürümler (kurulumun verdiği haliyle, 29 Kasım 2026)

| Paket | Sürüm |
|---|---|
| expo | 58.1.0 |
| expo-router | 58.0.33 |
| react / react-dom | 19.3.0 |
| react-native | 0.88.1 |
| typescript | 6.0.3 |
| jest / jest-expo | 30.5.2 / 58.0.16 |
| @testing-library/react-native | 14.1.0 |
| openapi-typescript (yalnız `gen:api`, kurulmaz) | 7.13.0 |

Kilit dosyası `package-lock.json` commit'lidir; kurulum `npm ci`. Yeni paket `npx expo install <paket>` ile eklenir (SDK ile
uyumlu sürümü seçer).

## Çalıştırma

```bash
cd app && npm ci
npx expo start --ios          # iOS simülatörü (Expo Go)
```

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
src/features/       ekranlar ve görünüm modelleri
src/state/          bellekteki oturum ve cihazdaki kişi ile ilk açılış onayı (expo-secure-store)
src/theme/          renk jetonları (açık/koyu), boşluk, yazı ölçeği
__tests__/          Jest + React Native Testing Library
```

## Ekranlar

Görünüm ve akış [docs/prototip](../docs/prototip/README.md)'ten gelir. Açılış: karşılama → kimin için → neye dikkat ediyor → Tara.

| Rota | Ekran |
|---|---|
| `/onboarding` · `/who` · `/profile` | Karşılama, kişi (ad yalnız telefonda), durum seçimi |
| `/` · `/scan` · `/review` | Tara, kamera, okunan metin ya da elle yazma (`/review?new=1` boş başlar) |
| `/results` · `/results/[conditionId]` · `/value/[field]` | Sonuç, Neden?, eksik sayı |
| `/settings` · `/privacy` · `/about` | Ayarlar, verilerim, hakkında |

Dört kural kodda tek yerde durur:

- **Okunan sayı kendiliğinden gönderilmez.** Taslakta yalnız yazılan ya da onaylanan değer vardır (`src/state/session.ts`).
- **Okunamayan satır varsa "Engel bulunmadı" görünmez.** Yanıt saklanmadan önce çevrilir (`withUnreadLines`), bütün ekranlar aynı şeyi okur.
- **Fotoğraf ve işaret aynı dikdörtgenden çizilir** (`src/features/results/photoFrame.ts`).
- **Tarama özelliği `connectScan` ile bağlanır** (`src/features/results/photo.ts`); bağlanana kadar bellekteki eşi çalışır.

Simgeler prototipin SVG yollarından üretilmiş, tek renkli PNG'lerdir ve `tintColor` ile boyanır; ek yerel paket gerekmez.
