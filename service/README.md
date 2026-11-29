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
| `run_labels.py` | CSV etiketlerini işler, Markdown rapor yazar | Levent |

**Kurulum ve çalıştırma:** kök README'deki kurulumdan sonra `.venv/bin/python service/run_labels.py [etiketler.csv rapor.md]`.

**API:** Sanal ortam etkin ve veri klasöründe `kurallar/durumlar.csv` hazırken `uvicorn nutriscan.api.main:app --no-access-log` komutunu çalıştır. Docker ile: `docker compose -f infra/docker-compose.yml up --build`. Hız sınırı `NUTRISCAN_RATE_LIMIT_PER_MINUTE` (varsayılan 60, `0` kapatır). Servis, veri doğrulayıcıdan (`python -m nutriscan.kb validate`) geçmezse açılmaz.

**Açılmıyorsa** (`A version must be provided for OpenAPI`): komutu depo kökünden çalıştır. Eski bir kurulumdan kalan `service/nutriscan.egg-info` klasörü (git yok sayar) `service/` içinden çalışınca paket sürümünü boş okutur; klasörü sil ya da kökten çalıştır.

**Ortam değişkenleri:** `NUTRISCAN_DATA_DIR` (varsayılan: depodaki `data/`), `NUTRISCAN_RULES_FILE` (varsayılan: `kurallar.csv`).

**LLM açıklaması** için depo kökünde `python -m pip install -e 'service[llm]'` çalıştır. Sağlayıcıda isteklerin saklanmayacağı
ve eğitimde kullanılmayacağı koşulu sağlandığında, API'yi başlatmadan önce `NUTRISCAN_LLM_PROVIDER=anthropic` ayarla.
`NUTRISCAN_LLM_MODEL` **zorunludur** (model adı kodda sabit değildir, NFR-9; sağlayıcı ve model seçimi Ö-08). İsteğe bağlı: `NUTRISCAN_LLM_EFFORT` (varsayılan `low`)
ve `NUTRISCAN_LLM_API_KEY` ayarlanabilir. `NUTRISCAN_LLM_DATA_AGREEMENT` zorunludur (Ö-08 koşulu): sağlayıcıyla yapılan
saklamama sözleşmesinin referansı, ör. `zdr: <kuruluş/sözleşme referansı>`; boşsa API başlamaz. Değer loglanmaz. Anahtar belirtilmezse Anthropic SDK kendi ortam yapılandırmasını kullanır.

**Durum:** Anlamsal arama (#26) kodda var, model ve eşik seçimi (#27) bekleniyor; serviste kapalı. Açıklama: şablon (#32), isteğe bağlı LLM (#38). Tasarım `docs/tasarim/02-mimari.md` dosyasında.
