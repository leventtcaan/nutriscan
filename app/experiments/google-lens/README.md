# Google Lens — manuel karşılaştırma

Bu klasör, kullanıcının Google Lens'ten kopyalayıp sohbette paylaştığı çıktıları
karşılaştırma amacıyla tutar. Lens uygulamaya entegre edilmedi; bu klasörde
kurulum, SDK veya API istemcisi yoktur. Tarafımızdan fotoğraf yükleme işlemi yapılmadı.

- [Eti gofret ham çıktısı](results/eti-chocolate-wafer.md)
- [Expo / ML Kit kayıtları](../expo-text-extractor/results/README.md)
- [Tesseract kayıtları](../tesseract/results/README.md)
- [Ortak protokol](../PROTOCOL.md)

Lens çıktısı doğru referans metin sayılmaz. Satırların karışması, tekrarlar,
eksik kelimeler ve sayı hataları elle doğrulanmış etiketle kontrol edilmelidir.
Kayıtta model/sürüm, süre ve CER bilinmiyor. Bu bir nihai kütüphane seçimi veya
cihaz içinde çalışan OCR adayı değildir. Kullanıcının seçtiği OCR hizmeti
Cloud Vision'dır; bu klasör Lens entegrasyonu içermez.

Güncel durum — 16 Aralık 2026: bu klasörde bir ürünün manuel çıktısı bulunur.
Lens'te daha iyi metin görülmesi üzerine Cloud Vision API denendi; 20 görsellik
okuma [Cloud Vision tarafında](../google-cloud-vision/results/README.md) tamamlandı.
Lens'e ait 20 görsellik test yapılmadı.

Kaynak: kullanıcının kendi testinden sohbette paylaştığı metin. Ortak Eti görseli
[resim_2](../resimler/resim_2.jpeg) adıyla bulunur; Lens'in okuduğu dosyayla bayt
eşitliği doğrulanmadı. Referans kontrolü açık kalır; #28'in seçim ve `PLAN.md`
durumu [ortak deney özetinde](../README.md) açıklanır.
