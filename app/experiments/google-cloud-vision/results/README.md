# Google Cloud Vision ön deneme kayıtları

Kayıt tarihi: **8 Aralık 2026**. Kaynak, kullanıcının kendi terminalinde yaptığı
gerçek API çağrılarının sohbette paylaşılan çıktılarıdır. Kayıt oluşturulurken
yeni bir API isteği yapılmadı. Anahtar kaydedilmedi.

| Ürün | Ham kayıt | Özellik / dil | Ağ dahil API gidiş-dönüşü |
|---|---|---|---:|
| Eti çikolatalı gofret | [Eti gofret](eti-chocolate-wafer.md) | DOCUMENT_TEXT_DETECTION / auto | 2806.8 ms |
| Monster Energy Pipeline Punch | [Monster](monster-pipeline-punch.md) | DOCUMENT_TEXT_DETECTION / auto | 4070.4 ms |

Her okuma tek görüntü ve tek OCR özelliği içerir. Süreler tekil ağ dahil
ölçümlerdir; saf sunucu OCR süresi, medyan/en kötü süre veya telefon performansı
değildir. Cihaz içi OCR süresiyle aynı metrik olarak karşılaştırılmaz.

İstek gövdesinde dil ipucu yoktur (`auto`). Görüntü özetleri önceki yerel
karşılaştırma dosyalarıyla eşleşir. Cloud Vision model sürümü ve kesin
çalıştırma tarih/saati bildirilmedi. Referans metin ve ikinci kişi kontrolü
olmadığından CER hesaplanmadı. Bu iki ön deneme nihai 20 etiket deneyinin veya
kütüphane seçiminin yerine geçmez. K10 kararı değiştirilmedi.

Ham metindeki harf, miktar, noktalama, satır sırası ve eksikler düzeltilmedi.
Sohbetin satır sonu gösterimleri gerçek satır sonlarına aktarıldı; `\*` ile
gösterilen yıldız ham metin bloğunda `*` olarak temsil edildi. Komut, kabuk istemi
ve süre/özellik satırları OCR metninden ayrılarak üst bilgiye alındı.
Paylaşılan metnin kesilmiş olma ihtimali kayıt dosyalarında açıkça belirtildi.

Fotoğraflar repoya kopyalanmadı. Kaynak, kullanıcının kendi test çıktısıdır;
kaynak/lisans envanteri ve referans kontrolü PR birleştirilmeden önce netleştirilecek.
`PLAN.md` işaretlenmedi; commit, push veya PR yapılmadı.
