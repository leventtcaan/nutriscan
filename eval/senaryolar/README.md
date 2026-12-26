# Kural sınavı senaryo kümesi

Bu dizindeki 20 YAML, **sentetik geliştirme senaryolarıdır**. Fiziksel ürün fotoğrafı ya da Open Food Facts ürün kaydı değildir; mağaza izni veya saha verisi gerektirmez. Saha/test kümesi yerine kullanılamaz. Etiket metni ve besin değerleri davranış sınırlarını sınamak için kurgulanmıştır; klinik eşik veya gerçek ürüne ait iddia değildir.

Her `beklenen` sonucu `docs/tasarim/09-degerlendirme-protokolu.md` §5 ve mevcut kural/kaynak kayıtlarına göre, senaryo çalıştırıcısı çalıştırılmadan önce yazılmıştır. İkinci kontrol `kontrol_eden` alanında inceleme bekliyor olarak işaretlidir. PR incelemesi bitmeden bu değerler onaylı altın sonuç sayılmaz. Senaryolar ürün modunda `Doğrulanamadı` üretebilen taslak kuralların mevcut durumunu da yansıtmaz; ürün sonucu ile beklenen sonuç karşılaştırması #30'daki kural incelemesinden sonra anlamlıdır.

`eval/kod/scenarios.py` bu dosyaları yükleyen ve aynı analiz hattında kural sınavını çalıştıran mevcut kontrolcü/çalıştırıcıdır. Bu issue kapsamında ona dokunulmadı (kod sahipliği `PLAN.md`'de Levent'tedir).

## Kapsam

- Çölyak: açık glutenli tahıl, ihtiyari iz beyanı, eksik çapraz temas bilgisi, yulaf, mevzuat istisnası, noktalamasız "içerebilir" ve olumsuz glutensiz beyanı.
- Diyabet, kronik böbrek hastalığı ve hipertansiyon: etiket besin değeri mevcut/eksik olma durumları; ürün başı klinik eşik varsayımı yapılmaz.
- Laktoz intoleransı, fenilketonüri ve sülfit hassasiyeti: kaynak eşleşmesi ve beyan yokluğunun sınırları.
- A1 boş/başlık-only girdi: yedi durumun tamamında belirsizliğin "Engel bulunmadı" üretmemesi.

Yayınlanmış mevzuat/kılavuz atıfları her YAML'deki `beklenen.*.kaynak` alanındadır. Tüm senaryoların bağımsız insan kontrolü beklenmektedir.
