# NutriScan

Paketli gıdanın içindekiler listesini ve besin tablosunu, kullanıcının seçtiği sağlık durumları için kaynaklı kurallarla değerlendirir; sonucu gerekçesi, kaynağı, kapsamı ve belirsizliğiyle gösterir. CSE 491/492 bitirme projesi · Akdeniz Üniversitesi Bilgisayar Mühendisliği · Grup 9 · Danışman: Dr. Taha Yiğit Alkan

**Nereden başlamalı:** [PLAN.md](PLAN.md) — şimdiki durak ve içindeki işler. Arayüz: [docs/prototip/](docs/prototip/README.md).
**Tek doğruluk kaynağı:** [docs/mimari-karar-belgesi.md](docs/mimari-karar-belgesi.md). Güncel kapsam, kararlar ve uygulama durumu oradadır.
**Uygulama tasarımı:** [docs/tasarim/](docs/tasarim/README.md) (18 Kasım 2026 denetimi ve tasarım paketi, öneri durumunda).

## V1 kapsamı

- Tek etiket başvurusu OCR ile okunur, kullanıcı metni düzeltebilir ve değerlendirme istek içinde yapılır.
- Ürün kataloğu, saklanan tarama geçmişi ve aynı kategoride alternatif ürün önerileri v1 kapsamında değildir.
- Hedef, etiketten kaynaklı kuralla değerlendirilebilen sağlık durumlarını kapsamak; kuralın olmadığı veya verinin yetmediği yerde **Doğrulanamadı** demektir. Sağlık durumu listesi için öneri (mevcut 7 durum) [docs/tasarim/12-karar-onerileri.md](docs/tasarim/12-karar-onerileri.md) Ö-05'te, ekip kararını bekliyor.
- Depodaki güncel kural dosyasında 17 satır ve 7 sağlık durumu bulunur. Bu, mevcut veri kapsamıdır; hedef kapsamla karıştırılmamalıdır.

## Hedeflenen mimari akış

```
etiket → OCR + kullanıcı düzeltmesi → böl + türle → sözlük/eşleme → kural tablosu → sonuç + kaynak + kapsam → açıklama
```

OFF taksonomisinde bulunmayan Türkçe eşanlamlılar, gıda ve kimyasal terimler embedding edilerek Qdrant'ta vektör aramasıyla eşleşme adayları bulunur. Qdrant yalnız aday üretir, sağlık sonucu vermez. Adım kodda var (#26, `service/nutriscan/matching/semantic.py`); kabul kuralı eşik + ilk iki aday farkı, tek maddeye benzerlikle bağlanmaz (kırmızı çizgi 4). Model ve eşik geliştirme kümesinde seçilecek (#27); o zamana kadar serviste kapalı. AI/araçlar kaynaklı kural araştırması ve taslağına yardım edebilir; her kural satırı iki ekip üyesince bağımsız doğrulanmadan etkinleştirilmez. Sonucu yalnız gözden geçirilmiş kural tablosu belirler; LLM sonucu değiştiremez.

## Repodaki mevcut uygulama

- `service/nutriscan/text.py`: etiket metnini ayırma ve normalize etme.
- `service/nutriscan/matching/lexical.py`: E-kodu, birebir, Türkçe çoğul ve bulanık eşleşme.
- `service/nutriscan/rules/engine.py`: CSV kural tablosuyla sonuç üretme.
- `service/nutriscan/pipeline.py`: bir etiketi sırayla böl → eşle → değerlendir.
- `service/run_labels.py`: etiket CSV'sinden Markdown raporu üretme.

**Kurulum (bir kez):**

```bash
uv venv .venv && uv pip install --python .venv/bin/python -e "service[test]"
```

**Hepsi birden (servis + PostgreSQL + Qdrant), tek komut:** `docker compose -f infra/docker-compose.yml up --build` → API `http://localhost:8000`. Port doluysa `NUTRISCAN_API_PORT`, `NUTRISCAN_PG_PORT`, `NUTRISCAN_QDRANT_PORT`.

`uv` yoksa: `python3 -m venv .venv && .venv/bin/pip install -e "service[test]"`. Testler: `.venv/bin/python -m unittest discover -s tests -v`.
- Analiz API'si `service/nutriscan/api/` (#17; çalıştırma `service/README.md`). Mobil uygulama `app/` (#11, #20, #35), anlamsal arama `service/nutriscan/matching/semantic.py` (#26), isteğe bağlı LLM anlatımı `service/nutriscan/explain/` (#38).

## Klasörler

| Klasör | İçerik | Sahibi |
|---|---|---|
| `docs/` | Karar belgesi, araştırma notları | Levent (editör) |
| `data/sozluk/` | Kavramlar ve eşanlamlılar | Ozan |
| `data/kurallar/` | Kural tablosu ve kanıt haritası | Hilal |
| `data/kanit/` | CTD/JECFA çıkarımları, yalnız bilgi | Hilal |
| `tests/` | Eşleme ve kural değerlendirme dosyaları | Hep birlikte |
| `service/` | Etiket işleme, eşleme ve kural prototipi | Levent |
| `app/` | Planlanan Expo mobil uygulaması | Ozan |
| `toplanti/` | Tarihli toplantı kayıtları ve hazırlıklar; güncel karar belgesi esas alınır | — |
| `plan/proposal/` | 18 Ekim 2026’da teslim edilmiş tarihsel proposal v1: [imzalı PDF](plan/proposal/NutriScan_CSE491_Proposal_v1.pdf), [Markdown kaynağı](plan/proposal/proposal-v1.md) ve [DOCX](plan/proposal/NutriScan_CSE491_Proposal_v1.docx) | — |
| `kaynak/` | Ders şablonları (değiştirilmez) | — |

## Kural hazırlığı ve güvence

AI veya ilgili araçlar, resmî mevzuat ve klinik kılavuzlardan kaynak konumu belirtilmiş aday kural satırları çıkarmada kullanılabilir. Eşik, kapsam ve istisnalar kaynaktan kontrol edilir; iki ekip üyesi bağımsız onaylamadan hiçbir satır etkinleştirilmez (taslak satırlar `data/kurallar/` içinde `durum_satir=taslak` olarak durur, K6). Kullanıcıya yönelik karar deterministik, onaylı kural tablosundan gelir.

## Çalışma şekli

Kısa dal açılır, sahibi merge eder; haftalık ortak inceleme yapılır. Kapsam ve karar değişikliği doğrudan belgeye yazılmaz: karar belgesine en fazla üç cümlelik öneri olarak gelir ve Çarşamba ekip senkronunda ya da Cuma danışman görüşmesinde karara bağlanır.

Önceki yönün (hane planlama) belgeleri `arsiv/eski-yon-2026-10` etiketinde durur: `git checkout arsiv/eski-yon-2026-10`.
