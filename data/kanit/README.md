# Araştırma kaynaklarına bağlantılar

`kanit.csv` yalnızca eşleşen kavram için araştırma kaynağına bağlantı ve kaynak sürümü taşır. Bu kayıtlar ürün sonucunu,
kural motorunu veya sağlık profiline ilişkin bir yorumu değiştirmez.

## Alanlar

| Alan | Anlamı |
|---|---|
| `evidence_id` | Depo içinde sabit ve benzersiz kanıt bağlantısı kimliği |
| `concept_id` | `data/sozluk/kavram.csv` içindeki madde kimliği |
| `source` | `CTD` veya `JECFA` |
| `scope` | `additive_general` genel katkı maddesi kaydıdır; `condition_specific` yalnız açıkça belirtilen, desteklenen durumla ilgilidir |
| `condition_id` | Yalnız `condition_specific` kayıtlarında `data/kurallar/durumlar.csv` içindeki durum kimliği |
| `relation` | Kaynağa yönlendiren, ürün kararı üretmeyen kayıt türü |
| `url` | Mutlak HTTPS kaynak bağlantısı |
| `source_version` | Kaynağın sürümü veya erişim bilgisi; tahmin edilmez |

CTD ve JECFA için mevcut kayıtlar kaynaklara yönlendirme bağlantısıdır. CTD ilişki kayıtları/çalışma sayıları ve JECFA değerlendirme
değerleri lisans ve yeniden kullanım koşulları netleşmeden kopyalanmaz. Kaynak envanteri `data/kaynaklar.csv`'de tutulur.
