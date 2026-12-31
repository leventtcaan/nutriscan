# NutriScan

Paketin arkasını telefonla çekersin. NutriScan içindekiler yazısını okur, seçtiğin sağlık durumu için önemli olan kelimeyi paketin
üstünde işaretler, nedenini ve kaynağını gösterir. **Emin olmadığında tahmin etmez, "Doğrulanamadı" der.**

CSE 491/492 bitirme projesi · Akdeniz Üniversitesi Bilgisayar Mühendisliği · Grup 9 · Danışman: Dr. Taha Yiğit Alkan

<!-- EKRAN GÖRÜNTÜSÜ: docs/gorseller/ içine sonuc.png, neden.png, dogrulanamadi.png konunca bu satırın yerine:
<p><img src="docs/gorseller/sonuc.png" width="240"> <img src="docs/gorseller/neden.png" width="240"> <img src="docs/gorseller/dogrulanamadi.png" width="240"></p>
Görüntüde "Kurallar ekip onayında" yazısı görünmeli, başkasının markası görünmemeli. -->

> Tıbbi tavsiye değildir. Bir kural iki kişi onaylamadan gerçek sonuç üretmez. Bugün yalnız çölyak ve laktoz kuralları onaylı.

## Bir örnek
Çölyak hastası biri için "İçindekiler: buğday unu, şeker, süt tozu." metni:

> **Uygun değil.** Bulunan: *buğday unu*. Kaynak: Türk Gıda Kodeksi Gıda Etiketleme Yönetmeliği, Ek-1.

Dört sonuç vardır: **Uygun değil · Dikkat · Engel bulunmadı · Doğrulanamadı.**

## Nasıl çalışır?

```mermaid
flowchart LR
  subgraph T[Telefon]
    F[Fotoğraf] --> O[Yazıyı okuma]
    O --> K[Kişi bakar,<br/>isterse düzeltir]
    G[Sonuç, neden, kaynak]
  end
  subgraph S[Servis · kişi bilgisi saklamaz]
    B[Maddelere böl] --> E[Sözlükte bul]
    E --> R[Kural tablosu]
  end
  K -- "metin + seçilen durumlar" --> B
  R -- "sonuç + gerekçe" --> G
  D[(Sözlük<br/>5.436 kavram)] -.-> E
  C[(Kurallar<br/>kaynağıyla)] -.-> R
```

- Etiket telefonda okunur. Yalnız listemizde olmayan paketin fotoğrafı, kullanıcı izin verdiyse, yapay zekâ hizmetine gider; bizde saklanmaz.
- Sonucu yalnız **kural tablosu** belirler. Yapay zekâ sonuç vermez ve sonucu değiştiremez.
- Tanınmayan bir madde, eksik bir değer ya da olmayan bir kural sonucu iyileştiremez, yalnız "Doğrulanamadı"ya çeker.

## Çalıştır
Python 3.12 gerekir.

```bash
python3 -m venv .venv && .venv/bin/pip install -e "service[test]"
```

**Servisi taslak kurallarla aç** (her yanıtta "DEMO" yazar):

```bash
.venv/bin/python app/scripts/demo_service.py 8000
```

**Başka bir pencerede sor:**

```bash
curl -s localhost:8000/v1/analyses -H 'content-type: application/json' -d '{"ingredients_text": "İçindekiler: buğday unu, şeker, süt tozu.", "conditions": ["colyak"]}' | python3 -m json.tool
```

**Uygulama** (Mac, Xcode, Node ve ilk derleme için yaklaşık 10 GB boş yer ister):

```bash
cd app && npm ci && EXPO_PUBLIC_API_URL=http://localhost:8000 EXPO_PUBLIC_TEST_RULES=1 npx expo run:ios
```

Kurulum yapmadan görmek için [docs/prototip/index.html](docs/prototip/README.md) tarayıcıda açılır. iPhone'a kurmak: [app/README.md](app/README.md).
Danışman demosu: [demo/README.md](demo/README.md).

**Testler:**

```bash
.venv/bin/python -m unittest discover -s tests
```
```bash
cd app && npx tsc --noEmit && npx jest
```

## Bugünkü durum · 31 Aralık 2026

| | Parça | Not |
|---|---|---|
| ✅ Çalışıyor | Fotoğraftan metin okuma, barkod, elle yazma | iPhone'da gerçek paketlerle denendi. Android'de okuma telefonda çalışıyor, ölçümü sürüyor |
| ✅ Çalışıyor | Barkoddan ya da ürün adından kayıtlı içindekileri bulma | Kayıt yoksa, izinle, yapay zekâ paketi okur ya da listeyi internette arar. Sonucu yine kural tablosu verir |
| ✅ Çalışıyor | Metni bölme, sözlükte bulma, kuralla karşılaştırma, kaynağını gösterme | Otomatik testli |
| 🔒 Çoğu kapalı | **Kurallar** | 19 durum için 62 satır; çölyak ve laktozun 9 satırı etkin, ötekiler taslak. Demo dışında taslak satırlar sonuç vermez |
| 🔒 Kapalı | Anlamsal arama (Qdrant), yapay zekâ ile açıklama | Kodu var, ayarı kapalı. İsabeti ölçülmeden açılmaz |
| 🧪 Demo | Servisin internetteki kopyası | Yalnız adresi bilenlere açık deneme sunucusu; yayın ortamı değil |
| ❔ Eksik ölçüldü | **Sonuçların doğruluğu** | İlk ölçüm: [olcum-1.md](docs/arastirma/olcum-1.md). Referansı iki yapay zekâ modeli etiketledi; insan referansıyla ölçüm yapılmadı |
| ❔ Ölçülmedi | Gerçek kullanıcıyla deneme | |

Sırada ne olduğu [PLAN.md](PLAN.md)'de.

## Nerede ne var?

| Klasör | İçerik |
|---|---|
| [`service/`](service/README.md) | Analiz servisi (Python, FastAPI) |
| [`app/`](app/README.md) | iPhone uygulaması (Expo, React Native) |
| [`data/`](data/README.md) | Sözlük, kurallar, kaynak ve lisans listesi |
| [`tests/`](tests/README.md) · `eval/` | Servisin testleri · ölçüm kodu |
| [`docs/mimari-karar-belgesi.md`](docs/mimari-karar-belgesi.md) | Neyi neden böyle yaptık: **tek doğruluk kaynağı** |
| [`docs/tasarim/`](docs/tasarim/README.md) · [`docs/arastirma/`](docs/arastirma/README.md) | Ayrıntılı tasarım · araştırma notları |
| `infra/` | Geliştirme ortamı (Docker) |
| `toplanti/` · `plan/proposal/` | Toplantı kayıtları · teslim edilmiş proje önerisi |

Projeye katkı ve değişmez kurallar: [AGENTS.md](AGENTS.md).

## Kaynaklar ve lisans
Madde adlarının bir bölümü [Open Food Facts](https://openfoodfacts.org) veritabanından gelir ve
[Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/) ile sunulur. Bütün kaynaklar:
[data/kaynaklar.md](data/kaynaklar.md). Projenin kendi kodu için henüz lisans seçilmedi.

Önceki yönün (hane planlama) belgeleri `arsiv/eski-yon-2026-10` etiketindedir.
