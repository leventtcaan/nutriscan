# Ürün yerine rehber: "ne arayayım, neden kaçınayım?"

> **ÖNERİ** (27 Aralık 2026). Kod yok; uç taslaktır, `openapi.yaml`'a eklenmedi.

## Sorun

"Uygun değil" sonucundan sonra ürün göstermek istiyoruz, ama 328 bisküviden çölyak için 1 aday çıkıyor ([ölçüm](urun-verisi.md)).
Oysa aynı veride adında ya da içindekilerinde "glutensiz" geçen 8 bisküvi ve kurabiye var. Yani raf boş değil; bizim kaydımız eksik.

## Öneri

Ürün adı vermeden, rafta neye bakılacağını söylemek. Metin **yalnız kural tablosundan** üretilir:

| Kural türü | Ekranda |
|---|---|
| `beyan` | **Üstünde yazsın:** "glutensiz" |
| `varlik` | **İçindekilerde şunlar varsa bırak:** buğday, arpa, çavdar… |
| `icerebilir` | **"İçerebilir" satırına da bak** |
| `miktar` | **Besin tablosunda bak:** tuz, 100 g'da … |
| hiçbiri uyarı üretmiyorsa | Rehber verilmez, nedeni yazılır |

Örnek (çölyak, bisküvi):

> Bisküvi ararken üstünde **"glutensiz"** yazanlara bak. İçindekilerde **buğday, arpa, çavdar, yulaf** ya da **gluten** geçiyorsa bırak.
> "İçerebilir" satırını da oku. Bu liste her adı kapsamaz; aldığın paketi yine tara.

Ürün verisi, PostgreSQL ve lisans gerektirmez, eskimez. Kategori yalnız cümlede geçer; sonucu etkilemez.

## Ölçüm: bu kelimeler ne kadarını yakalar?

Kural tablosundaki hedeflerin sözlükteki Türkçe adları alındı ve 1.880 Türkçe gıda etiketinde düz metin olarak arandı. Karşılaştırma
bizim motorumuzdur, gerçek değildir: motorun kaçırdığını bu tablo da göstermez. Kurallar taslaktır.

| Durum | Motorun bulduğu etiket | Kelimelerin yakaladığı | Fazladan işaretlenen |
|---|---|---|---|
| Laktoz | 611 | 590 (%97) | 158 |
| Yumurta | 149 | 140 (%94) | 61 |
| Soya | 162 | 153 (%94) | 58 |
| Çölyak | 457 | 400 (%88) | 32 |
| Yer fıstığı | 78 | 64 (%82) | 38 |
| Susam | 33 | 24 (%73) | 60 |
| Böbrek (fosfat katkısı) | 282 | 118 (%42) | 2 |
| Balık | 13 | 3 | 7 |
| Sert kabuklu | 198 | **0** | 0 |

**Ne öğrendik?**
- Çölyak ve laktozda kısa liste işe yarıyor. "Fazladan" sayısı çoğunlukla "içerebilir" satırından geliyor olabilir; ayrıştırılmadı.
- **Sert kabukluda sıfır:** kuralın hedefi "sert kabuklu yemiş" grubu ve Türkçe adı yok. Rafta kimse bunu aramaz; fındık, ceviz, badem
  yazmalı. Liste, hedefin alt kavramlarından ekipçe seçilmeli.
- **Balık:** "balığı" ekini düz arama kaçırıyor; "tahin" de susam diye görünmüyor. Eş adlar gerekiyor.
- **Laktoz için "laktozsuz yazsın" diyemeyiz:** kural tablosunda bu beyanın satırı yok. Kaynaklı satır eklenmeden rehber de söylemez.

Bu yüzden rehber **eksiksiz liste gibi sunulmaz**; "aldığın paketi yine tara" cümlesi zorunludur.

## Uç taslağı

```yaml
/v1/shopping-guide:
  post:                       # durumlar adres satırında gitmesin
    requestBody: { conditions: [colyak], category_tr: "bisküvi" }   # kategori yalnız cümle için, isteğe bağlı
    responses:
      200:
        guides:
          - condition_id: colyak
            look_for:   [{ text_tr: "glutensiz", rule_id: CEL-03, source: {...} }]
            avoid:      [{ text_tr: "buğday", concept_id: "en:wheat", rule_id: CEL-01, source: {...} }]
            also_check: [{ kind: may_contain, rule_id: CEL-02 }]
        unavailable: [{ condition_id: fenilketonuri, reason_tr: "Kurallar bu durumda ürün eleyemiyor." }]
        notice_tr: "Bu liste her adı kapsamaz; aldığın paketi yine tara."
        versions: {...}
```

- Yalnız **etkin** satırlardan üretilir; bugün çölyak ve laktoz için satır var (28 Aralık).
- Her kelime kural kimliğini ve kaynağını taşır. LLM kullanılmaz.
- Muafiyetler (`muaf`) kelime listesine girmez: "buğday nişastası bazlı glikoz şurubu" gibi istisnalar taramaya bırakılır.

## Karar bekleyenler

1. Rehberde gösterilecek kısa kelime listesi nerede dursun? Önerim: kural tablosuna bağlı ayrı bir CSV, aynı iki kişilik onayla.
2. Sıra: önce rehber, ürün adayı ancak veri yettiğinde mi? Önerim: evet.
