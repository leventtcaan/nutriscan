# OPPO CPH2067 — Android ML Kit ham okuma koşusu

20 fotoğraf × iki biçim = 40 ham kayıt. Telefon: OPPO CPH2067, Android 11 / API 30; ML Kit bağımlılığı 16.0.1.
Cihaz testleri ve toplu kayıt testi geçti: `OK (5 tests)`.

**İnsan referansı kontrolü bekleniyor; doğruluk oranı, kaçan uyarı, sessiz kaçırma ve A/B/C kararı bu kayıtta yok; [ön karar araştırma notunda](../../../../../docs/arastirma/ocr-deneme.md).**
Ozan, referans kontrolünü sonra yapacağını belirttiği için ham kayıtlar insan kontrolünden önce toplandı.
Referans yalnız özgün fotoğraflarla kontrol edilmeli; OCR çıktılarından cevap üretilmemeli.

Aşağıdaki sayılar yalnız ham okuma süreleri ve satır sayılarıdır; metin doğruluğunu göstermez.
Süre = `wholeMs + tilesMs`; çözme ve başlatma maliyetleri dahil. Sıra her fotoğrafta önce bütün, sonra bütün + parçalı.
İlk model başlatması ve tek koşu/sabit sıra nedeniyle bu tablo bir hız üstünlüğü kanıtı değildir.

| Biçim | Kayıt | Ortalama (ms) | Medyan (ms) | En kısa–uzun (ms) | Boş okuma |
|---|---:|---:|---:|---:|---:|
| Yalnız bütün | 20 | 518.55 | 483.0 | 231–1091 | 0 |
| Bütün + parçalı | 20 | 1547.05 | 1474.0 | 904–2521 | 0 |

| Fotoğraf | Bütün süre (ms) | Bütün satır | Bütün + parçalı süre (ms) | Bütün + parçalı satır |
|---|---:|---:|---:|---:|
| resim_1 | 1091 | 20 | 1095 | 20 |
| resim_2 | 920 | 11 | 2521 | 15 |
| resim_3 | 449 | 20 | 1598 | 23 |
| resim_4 | 520 | 29 | 1762 | 35 |
| resim_5 | 796 | 35 | 2259 | 38 |
| resim_6 | 574 | 36 | 2173 | 39 |
| resim_7 | 557 | 19 | 1847 | 25 |
| resim_8 | 535 | 47 | 1890 | 49 |
| resim_9 | 510 | 14 | 1394 | 14 |
| resim_10 | 424 | 40 | 1401 | 42 |
| resim_11 | 596 | 22 | 1752 | 26 |
| resim_12 | 231 | 11 | 904 | 12 |
| resim_13 | 315 | 12 | 1054 | 12 |
| resim_14 | 335 | 18 | 1138 | 18 |
| resim_15 | 285 | 9 | 990 | 11 |
| resim_16 | 406 | 17 | 1284 | 18 |
| resim_17 | 502 | 38 | 1605 | 42 |
| resim_18 | 464 | 16 | 1414 | 17 |
| resim_19 | 428 | 39 | 1326 | 44 |
| resim_20 | 433 | 27 | 1534 | 39 |

Tüm kayıtlarda `unreadDetectionAvailable: false`. Uygulamanın ayıklaması bu kayıtlar için okumanın tam olduğunu iddia edemez.
Fotoğraf özetleri aktarım komutunda depodaki özgün dosyalarla doğrulandı. `complete.json` 40 kaydın tamamlandığını bildirir.

Çevrimdışı çalışma ve gerçek kameradan sonuç ekranına geçiş bu koşuda ayrıca sınanmadı.
Sonraki adım: insan referansını kontrol edip sabitlemek; sonra aynı ayıklama ve demo servisiyle uyarı karşılaştırması.

Uygulamanın kendi ayıklamasıyla 40 kayıt işlendi: 22 `label`, 18 `no_ingredients`; tam okundu iddiası 0. Ayrıntılar `parsed.jsonl` içinde. Bu sayılar insan referansıyla doğruluk karşılaştırması değildir.
