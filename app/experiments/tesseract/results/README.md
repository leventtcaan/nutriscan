# Tesseract ön deneme kayıtları

Kayıt tarihi: **8 Aralık 2026**. Nihai 20 etiket deneyi veya seçim kararı değildir.

| Ürün | Kayıt | Kaynak |
|---|---|---|
| Monster Energy Pipeline Punch | [Monster](monster-pipeline-punch.md) | Kullanıcının PSM 3 çıktısı ve aynı dosyadaki yerel PSM 3/6/11 tekrarları |
| Eti çikolatalı gofret | [Eti gofret](eti-chocolate-wafer.md) | Kullanıcının PSM 3 çıktısı |

Ortam: bilgisayarda Node/WebAssembly; Tesseract.js 6.0.1 / core 6.1.2,
motor 5.1.0-284-g9c08, dil `tur`, model `tessdata_best`, OEM 1.
Model SHA-256: `e0c3338dc17503dc7d335a507c9ae01b2b46cfd07561171e1e1ac55d85e8e438`.
Sabitlenmiş model kaydı: [model.json](../model.json).

Başlatma ve OCR çağrısı süreleri ayrıdır. Bunlar tekil masaüstü okumalarıdır;
medyan/en kötü süre veya telefon performansı olarak raporlanamaz.
Referans metin ve ikinci kişi kontrolü bulunmadığından CER hesaplanmadı.

Ham çıktıdaki yazım, satır sırası ve miktarlar düzeltilmedi. Sohbetteki satır sonu
gösterimleri gerçek satır sonlarına aktarıldı. Kullanıcının Monster çıktısındaki
`&#x20;` gösterimi aynen korundu; yerel tekrarda bunun yerinde bir boşluk bulunuyor.
Terminal komutu, motor tanılama satırları ve kabuk istemi ham OCR metninden ayrıldı.

İlk kayıt sırasında fotoğraflar kopyalanmadı. Yerel dosya boyutları ve SHA-256 özetleri doğrulandı.
Kullanıcı çıktılarının kaynağı bu sohbetteki kendi test paylaşımlarıdır;
16 Aralık itibarıyla aynı özetlere sahip ortak görseller [resim_1](../../resimler/resim_1.png)
(Monster) ve [resim_2](../../resimler/resim_2.jpeg) (Eti) adıyla bulunur. İlk iki
üründe metnin büyük bölümünün kaçırılması nedeniyle bu adayda 20 görsellik
okumaya devam edilmedi. [Cloud Vision kayıtları](../../google-cloud-vision/results/README.md)
20 görseli içerir. Referans kontrolü ve CER tamamlanmadı; #28 için Cloud Vision seçimi kaydedildi; `PLAN.md` kutusu işaretlendi.
