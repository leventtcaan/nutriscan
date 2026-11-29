# tests/fixtures — sabit test verisi

`kurallar.csv`: motor, API ve doğrulayıcı testlerinin okuduğu **sabit** kural tablosu (9601bab anındaki taslak tablo,
`04-veri-modeli.md` §3 şeması). Ürün tablosu `data/kurallar/kurallar.csv` gözden geçirildikçe değişir; motorun mantığını
sınayan testler bu değişikliklerle kırılmasın diye buradan okur. Bu dosya ürünle gitmez ve hiçbir sonucun kaynağı değildir.
Ürün tablosunun kendisi (şema, doğrulayıcı: 0 hata) `data/` üzerinden sınanır. Yardımcılar: `tests/rule_fixture.py`.

`durumlar.csv`: aynı anın (9601bab) durum tablosu (`04-veri-modeli.md` §3.2 şeması). Fikstür kuralları bu tabloya göre
yazıldı (ör. DM-01 şekerleri okur, diyabet `sekerler_g_100` ister); ürün tablosu `data/kurallar/durumlar.csv` ise
#62'den beri diyabet için karbonhidrat istiyor. Yerel demo servisi (`app/scripts/demo_service.py`) fikstür kurallarını
bu tabloyla açar ki uygulama test kurallarının okuduğu alanı sorsun. API testleri aynı içeriği `tests/api_fixtures.py`
içindeki `CONDITIONS_ROWS` ile kendisi yazar; ürün servisi ürün tablosunu okumaya devam eder.
