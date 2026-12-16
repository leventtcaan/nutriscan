# resim_14 — Google Cloud Vision

- Kaynak: kullanıcının sağladığı yerel fotoğraf, `app/experiments/resimler/resim_14.jpeg`.
- Görüntü SHA-256: `e7f9fb59d05d0a568997b979a16a3037b2a8e86d7fb87671c4dce180f7e29575`. Boyut: 118649 bayt.
- İstek başlangıcı (UTC): 2026-12-16T17:47:18.622Z.
- Kayıt bitişi (UTC): 2026-12-16T17:47:19.099Z.
- Özellik: `DOCUMENT_TEXT_DETECTION`. Dil: `auto` (dil ipucu gönderilmedi).
- Durum: `completed`. Bir görüntü, bir OCR özelliği; otomatik tekrar yok.
- Ağ dahil API gidiş-dönüşü: **475.9 ms**. Metin boş: hayır.
- Cloud Vision model sürümü API tarafından bildirilmedi. Referans/CER: [..].

## Ham çıktı

```text
ÖZKAN KURUYEMİŞ
KARIŞIK KURUYEMİŞ
MIXED NUTS
СМЕСЬ ОРЕХОВ
İçindekiler: Kabak Çekirdeği, İç Yer Fıstığı, İç Badem,
Sarı Leblebi, İç Fındık, Kabuklu Antep Fıstığı,
Beyaz Leblebi, Tuz, Buğday Unu.
Gluten İçerir.
Ingredients: Pumpkin seeds, Inside of peanut, Inside of
almond, Yellow chickpeas, Inside of Hazelnut,
Shelled pistachio, White chickpeas, Salt, Wheat flour.
Contains gluten.
Состав: Семена тыквы, внутри арахиса,
внутри миндаля, желтый нут, внутри фундука,
очищенные фисташки, Белый нут,
соль, пшеничная мука.
Содержит глютен
URT: 03/09/2026
```

Ham metin düzeltilmedi. Son satırda eksik satır sonu varsa yalnız Markdown bloğunu kapatmak için eklendi; JSON kaydındaki `text` birebir yanıttır.
