# service/ — analiz servisi (Python paketi `nutriscan`)

| Dosya | Ne yapar | Sahibi |
|---|---|---|
| `nutriscan/text.py` | Etiket metnini normalize eder, içerik ifadelerine böler, "içerebilir" ve beyanları ayırır (C3) | Ozan |
| `nutriscan/matching/lexical.py` | E-kodu, birebir eşanlamlı, Türkçe çoğul ve bulanık eşleşme (C4) | Ozan |
| `nutriscan/rules/engine.py` | Kural tablosu satırlarını çalıştırır, durum başına sonuç üretir (C6) | Levent |
| `nutriscan/pipeline.py` | Bir etiketi sırayla böl → eşle → değerlendir; API ve ölçüm betikleri bunu çağırır | Levent |
| `nutriscan/config.py` | Veri klasörü, kural dosyası ve eşikler (`data/config/esikler.toml`); başka hiçbir yerde yol ya da eşik yazılmaz | Levent |
| `nutriscan/types.py` | Ortak sözlük: dört sonuç (`Outcome`) ve önem sırası. Değişmeden önce gruba haber verilir | Levent |
| `nutriscan/codes.py` | Türkçe veri değerleri ↔ İngilizce API kodları; bilinmeyen değer hata verir | Levent |
| `nutriscan/products/` | İsteğe bağlı ürün deposu (PostgreSQL): Open Food Facts Türkiye ürünlerini indirir, saklar, sözlükle okur | Levent |
| `run_labels.py` | CSV etiketlerini işler, Markdown rapor yazar | Levent |

**Kurulum ve çalıştırma:** kök README'deki kurulumdan sonra `.venv/bin/python service/run_labels.py [etiketler.csv rapor.md]`.

**API:** Sanal ortam etkin ve veri klasöründe `kurallar/durumlar.csv` hazırken `uvicorn nutriscan.api.main:app --no-access-log` komutunu çalıştır. Docker ile: `docker compose -f infra/docker-compose.yml up --build`. Hız sınırı `NUTRISCAN_RATE_LIMIT_PER_MINUTE` (varsayılan 60, `0` kapatır). Servis, veri doğrulayıcıdan (`python -m nutriscan.kb validate`) geçmezse açılmaz.

**Açılmıyorsa** (`A version must be provided for OpenAPI`): komutu depo kökünden çalıştır. Eski bir kurulumdan kalan `service/nutriscan.egg-info` klasörü (git yok sayar) `service/` içinden çalışınca paket sürümünü boş okutur; klasörü sil ya da kökten çalıştır.

**Ortam değişkenleri:** `NUTRISCAN_DATA_DIR` (varsayılan: depodaki `data/`), `NUTRISCAN_RULES_FILE` (varsayılan: `kurallar.csv`).

**Ürün verisi (Ö-16, isteğe bağlı).** Analiz servisi buna ihtiyaç duymaz. Kurulum: `python -m pip install -e 'service[products,products-fetch]'`,
bir PostgreSQL ve `NUTRISCAN_PRODUCTS_DSN` (ör. `host=127.0.0.1 dbname=nutriscan user=nutriscan`). Depo kökünden sırayla:

1. `python -m nutriscan.products migrate`: `products` şemasını kurar ya da eksik göçleri uygular.
2. `python -m nutriscan.products fetch`: resmî Parquet dökümünün yalnız Türkiye satırlarını, yalnız gereken sütunlarla `var/products/`
   klasörüne indirir (git yok sayar). Yarıda kalırsa aynı komut kaldığı yerden sürer; `--budget-mb` (varsayılan 480) aşılamaz; en çok
   Türkiye ürünü olan bloklar önce iner, okunan oran `coverage.json`'a yazılır.
3. `python -m nutriscan.products load`: etiketleri ekler. Etiket satırı güncellenmez, değişen etiket yeni satırdır; eski tarihli döküm bir şey değiştirmez.
4. `python -m nutriscan.products read`: Türkçe etiketleri analizle aynı eşleme hattından geçirir. Sözlük değişince yeniden çalıştırılır.
5. `python -m nutriscan.products photos`: paket fotoğraflarından okunmuş yazıları ve küçük ön yüz resimlerini OFF'un açık deposundan
   indirip ekler. Yarıda kalırsa kaldığı yerden sürer. Yazıyı makine okuduğu için yalnız uyarı verebilir.

`python -m nutriscan.products store-pages --file <dosya>`: depo dışında toplanan market sayfalarındaki içindekileri yükler, öncekinin
yerine geçer (`data/kaynaklar.csv` › `sok-market`; yalnız yerel demo, halka açılmadan önce yazılı izin gerekir).

Sayıları yeniden ölçmek için `python -m nutriscan.products report`; son ölçüm: [docs/arastirma/urun-verisi.md](../docs/arastirma/urun-verisi.md).

Tanıma ucu `POST /v1/products` (gövde: `barcode` ya da `front_text`) ürünün adını ve kayıtlı içindekilerini döner; sonuç vermez.
Aday ucu `POST /v1/alternatives` (gövde: `category`, `conditions`). İkisi de varsayılan olarak kapalıdır; servis
`NUTRISCAN_PRODUCTS_DSN` ile başlatılınca açılır. Veritabanı yoksa ya da düşerse yalnız bu iki uç 503 döner. Durum listesi
gövdede gider, saklanmaz ve loglanmaz.

Depo dökümden yeniden kurulabilir. Yeni bir alan eklenince eski satırlar değişmez; veritabanını boşaltıp `migrate`, `load` ve
`read` adımlarını yeniden çalıştırın. Eski sürümle inmiş klasörü `load` reddeder.

Şemayı değiştirmek için `products/migrations/` altına sıradaki numarayla yeni dosya eklenir; uygulanmış dosya değiştirilmez.
Testler geçici bir PostgreSQL kümesi kurar (Homebrew `postgresql@18` ya da `NUTRISCAN_TEST_PG_BIN`); PostgreSQL yoksa atlanır.

**LLM açıklaması** için depo kökünde `python -m pip install -e 'service[llm]'` çalıştır. Sağlayıcıda isteklerin saklanmayacağı
ve eğitimde kullanılmayacağı koşulu sağlandığında, API'yi başlatmadan önce `NUTRISCAN_LLM_PROVIDER=anthropic` ayarla.
`NUTRISCAN_LLM_MODEL` **zorunludur** (model adı kodda sabit değildir, NFR-9; sağlayıcı ve model seçimi Ö-08). İsteğe bağlı: `NUTRISCAN_LLM_EFFORT` (varsayılan `low`)
ve `NUTRISCAN_LLM_API_KEY` ayarlanabilir. `NUTRISCAN_LLM_DATA_AGREEMENT` zorunludur (Ö-08 koşulu): sağlayıcıyla yapılan
saklamama sözleşmesinin referansı, ör. `zdr: <kuruluş/sözleşme referansı>`; boşsa API başlamaz. Değer loglanmaz. Anahtar belirtilmezse Anthropic SDK kendi ortam yapılandırmasını kullanır.

**Durum:** Anlamsal arama (#26) kodda var, model ve eşik seçimi (#27) bekleniyor; serviste kapalı. Açıklama: şablon (#32), isteğe bağlı LLM (#38). Tasarım `docs/tasarim/02-mimari.md` dosyasında.
