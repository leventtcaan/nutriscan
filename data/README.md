# data/ — bilgi tabanı

Kodun değil, verinin yaşadığı yer. Kural eklemek = satır eklemek; kod değişmez (karar belgesi K5, §4).

| Klasör / dosya | Ne | Biçim | Sahibi |
|---|---|---|---|
| `sozluk/` | Kavramlar (`concept`) ve eşanlamlılar (`alias`, ilişki türüyle) | CSV | Ozan |
| `sozluk/olasi_kaynak.csv` | Her kavramın gelebileceği alerjen kaynakları (yapay zekâ çıkarımı, `uret_kaynak.py`). Sonuç vermez; yalnız "listede yok" yazısını engeller | CSV | Levent |
| `sozluk/yabanci_esanlamli.csv` | Aynı kaynağın öteki dillerdeki adları (ithal etiketler). Etiket o dilde yazıldıysa okunur | CSV | Ozan |
| `kurallar/` | Kural tablosu (`rule`): varlık · miktar · beyan | CSV | Hilal |
| `kanit/` | CTD/JECFA çıkarımları (`evidence`), yalnız bilgi | CSV | Hilal |
| `kaynaklar.md` | Her kaynağın sürümü, lisansı, alınan alanlar | Markdown | Hilal |

## Onay

Taslak yazım, bağ ve kural satırları iki kişi onaylamadan etkin olmaz (K6, K8). Kendi eklediğin satırı onaylayamazsın.

```bash
.venv/bin/python data/onay.py hazirla <ürünler.jsonl>   # sayfayı var/onay/ altına üretir (1–2 dakika)
.venv/bin/python data/onay.py sun --lan                 # adresi yazar; telefon aynı Wi-Fi'da açabilir
.venv/bin/python data/onay.py isle var/onay/cevap-<ad>.json
```

1. Sayfada GitHub adını yaz. Kartlar en çok etkiden başlar. Klavye: **D** doğru, **Y** yanlış, **E** emin değilim, **⌫** geri.
   Kural kartında kaynağı açıp ilgili bölümü okumadan "doğru" deme.
2. "Cevapları kaydet" dosyayı bilgisayara yazar. Sayfa başka bilgisayarda hazırlandıysa dosyayı kendi bilgisayarına al.
3. `isle` komutunu **kendi** bilgisayarında çalıştır: Git kimliğin cevaptaki adla aynı olmalı. Değişen CSV'leri ve
   `onay_kararlari.csv`'yi PR ile gönder. Arkadaşının verdiği kararı onun adına bildiriyorsan `isle … --bildir`; kayda
   "<adın> bildirdi" yazılır. Karar onun değilse PR'da söylesin: tek "yanlış" satırı taslağa döndürür.

İki kişi ayrı dallarda onay verdiyse birleştirirken CSV'de iki taraftan birini alın (`onay_kararlari.csv` kendiliğinden birleşir),
sonra `esitle` komutunu çalıştırın: hücreleri karar kaydından yeniden yazar. Kararını değiştirmek için sayfayı yeniden hazırla ve
"Daha önce karar verdiklerim" destesini aç.

Tek "yanlış" satırı taslakta tutar. Onay satırın o günkü içeriğine verilir; satır ya da kuralın kaynağı değişirse yeniden sorulur. `denetle` komutu etkin
satırların onay kaydını kontrol eder, CI da koşar. Ürün dosyası depoda yoktur (`service/README.md` › Ürün verisi).

Sütunlar karar belgesi §4'teki şemayı izler. Lisansı `kaynaklar.md`'ye yazılmamış veri buraya girmez.
