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
cihaz içinde çalışan OCR adayı değildir; mevcut K10 kararı değiştirilmedi.

Kaynak: kullanıcının kendi testinden bu sohbette paylaştığı metin. Görsel
kopyalanmadı. Kaynak/lisans envanteri ve referans kontrolü PR birleştirilmeden önce
netleştirilecek. `PLAN.md` işaretlenmedi; commit, push veya PR yapılmadı.
