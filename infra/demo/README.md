# Demo sunucusu

Danışman demosu için: telefon evdeki bilgisayara değil bu adrese bağlanır. **Staging ya da production değildir**; taslak kurallarla
çalışır ve her ekranda bunu söyler. Demo bitince tek komutla silinir.

- **Kim görür:** yalnız adresi bilen. Adresin ilk parçası rastgele bir anahtardır, anahtarsız istek 404 alır. Adres depoya yazılmaz.
- **Ne durur:** ürün verisi. Sağlık durumu, kişi ve fotoğraf saklanmaz, erişim günlüğü tutulmaz.
- **Ötekilerden ayrı:** kendi klasörü, veritabanı, parolaları ve bellek sınırı var. Veritabanı dışarıya kapalıdır.
- **Yetkiler:** servis veritabanını okur; yalnız yapay zekânın okuduğu paketleri yazabilir.

## Kurma ve güncelleme
1. `bash infra/demo/kur.sh <ssh adı> <bu bilgisayardaki ürün veritabanı>`: son commit'i kurar. Tekrar çalıştırmak günceller; okunmuş paketler kalır.
2. İlk kurulumda alan adına `A` kaydı eklenir. `nutriscan.caddy.ornek` içindeki `@ALAN_ADI@` ve `@ANAHTAR@` (sunucudaki `.env`)
   doldurulup vekilin site klasörüne konur. Önce `caddy validate`, sonra `caddy reload`: hatalı dosya öteki siteleri de durdurur.
3. Bilinmeyen paketi yapay zekânın okuması için sunucuda `llm.env` (`chmod 600`): `NUTRISCAN_PACKS_API_KEY`, `NUTRISCAN_PACKS_MODEL`. İçindekileri bilinmeyen ürünü internette araması için aynı dosyada `NUTRISCAN_LISTS_API_KEY`, `NUTRISCAN_LISTS_MODEL`. Tanınmayan kelimeler için `NUTRISCAN_WORDS_API_KEY`, `NUTRISCAN_WORDS_MODEL`; yoksa "listede yok" daha az çıkar.
   Günlük sınır `GUNLUK_PAKET` (200).

**Geri alma:** önceki commit'te 1. adım. **Silme:** site dosyasını kaldır, vekili yeniden yükle, `bash infra/demo/sil.sh <ssh adı>`.
