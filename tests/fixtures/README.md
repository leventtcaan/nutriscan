# tests/fixtures — sabit test verisi

`kurallar.csv`: motor, API ve doğrulayıcı testlerinin okuduğu **sabit** kural tablosu (9601bab anındaki taslak tablo,
`04-veri-modeli.md` §3 şeması). Ürün tablosu `data/kurallar/kurallar.csv` gözden geçirildikçe değişir; motorun mantığını
sınayan testler bu değişikliklerle kırılmasın diye buradan okur. Bu dosya ürünle gitmez ve hiçbir sonucun kaynağı değildir.
Ürün tablosunun kendisi (şema, doğrulayıcı: 0 hata) `data/` üzerinden sınanır. Yardımcılar: `tests/rule_fixture.py`.
