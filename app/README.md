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
| `mock:error` · `mock:empty` · `mock:slow` | Hata, boş liste, 5 sn gecikme (ekran durumlarını görmek için) |
| `http://…` · `https://…` | Gerçek servis (#35), ör. `http://localhost:8000` |

Tanınmayan değer uygulamayı başlatırken hata verir; sessizce sahte API'ye düşülmez.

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

## Klasörler

```
app/                expo-router rotaları (ince; yalnız ekranı çağırır)
src/api/            ApiClient arayüzü, HTTP istemcisi, sahte istemci, üretilmiş tipler
src/i18n/tr.json    bütün arayüz metinleri; forbidden.ts yasak sözcük taraması (kırmızı çizgi 2)
src/features/       ekranlar ve görünüm modelleri
src/theme/          renk jetonları (açık/koyu), boşluk, yazı ölçeği
__tests__/          Jest + React Native Testing Library
```
