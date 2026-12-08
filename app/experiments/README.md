# OCR denemeleri — #28

Her aday kendi klasöründe ve kendi bağımlılıklarıyla çalışır:

```text
app/experiments/
  PROTOCOL.md                 Ortak ön protokol
  expo-text-extractor/         Telefonda kamera/galeri → ML Kit veya Apple Vision
    results/                  Monster ve Eti gofret ön deneme kayıtları
  tesseract/                  Bilgisayarda yerel fotoğraf → Türkçe Tesseract
    results/                  Monster ve Eti gofret ön deneme kayıtları
  google-lens/                Yalnız manuel karşılaştırma; SDK/API entegrasyonu yok
    results/                  Kullanıcının Eti gofret Lens çıktısı
  google-cloud-vision/        Kullanıcı isteğiyle ayrı bulut karşılaştırması
    results/                  Monster ve Eti gofret gerçek API ön denemeleri
```

- [Expo denemesi ve telefon bağlantısı](expo-text-extractor/README.md)
- [Tesseract kurulumu ve fotoğraf okuma](tesseract/README.md)
- [Ortak protokol](PROTOCOL.md)
- [Karar kaydı taslağı](../../docs/arastirma/ocr-deneme.md)
- [Expo ham çıktıları](expo-text-extractor/results/README.md)
- [Tesseract ham çıktıları](tesseract/results/README.md)
- [Google Lens manuel karşılaştırması](google-lens/README.md)
- [Google Cloud Vision kurulumu ve önizleme](google-cloud-vision/README.md)
- [Google Cloud Vision ham çıktıları](google-cloud-vision/results/README.md)

Expo projesi eskiden `app/experiments/ocr/` altındaydı; yeni yolu
`app/experiments/expo-text-extractor/`. Açık Metro sunucusunu yeni klasörden
`npm start` ile başlatın. Telefonda kurulu 0.1.1 APK'sı aynı uygulamadır;
yalnız bu klasör değişikliği için APK'yı tekrar kurmak gerekmez.
Yeni bir Android derlemesi gerektiğinde `npm run build:android` ön adımı,
eski mutlak yolları içeren üretilmiş Android projesini yeniden oluşturur.
Taşıma sonrası APK yeniden derlenmedi; mevcut 0.1.1 APK'sı korunuyor.

Tesseract şu aşamada bilgisayar ön denemesidir. Telefon uygulamasına ve ana
NutriScan uygulamasına eklenmedi. Aynı fotoğrafla doğruluk karşılaştırılabilir;
bilgisayar süresi Oppo A72 performansı olarak raporlanamaz. iOS ayrıca doğrulanır.

Ham metne otomatik düzeltme uygulanmaz. Görseller, modeller, bağımlılıklar ve
üretilmiş derlemeler Git'e eklenmez. Araçlar sonuç dosyası oluşturmaz.
8 Aralık'ta kullanıcı isteğiyle Monster ve Eti gofret ham çıktıları adayların
`results/` klasörlerine elle kaydedildi. Bunlar ön denemedir; referans doğrulaması,
CER ve nihai deney tamamlanmadı. Kaynak/lisans envanteri PR birleştirilmeden önce netleşmeli.
Cloud Vision aracı kullanıcı isteğiyle ayrı deneme olarak eklendi. Bu aracın
`recognize` komutu seçilen fotoğrafı Google'a gönderir; `preview`, kurulum ve
testler göndermez. Ana uygulamaya eklenmedi; K10 değiştirilmedi.
20 etiketlik deney tamamlanmadan nihai kütüphane seçilmez, `PLAN.md`
işaretlenmez. Çalışma `ozan/28-ocr-denemesi` dalındadır; #28 ayrı PR ile ilerler.

## Ara commit kapsamı — 8 Aralık 2026

Kullanıcı, araçların ve iki ürünün ham ön deneme kayıtlarının bu dalda ara commit
olarak saklanmasını onayladı. Kaynak/lisans envanterini Hilal'in PR hazır olduğunda,
birleştirmeden önce tamamlaması için bu ara commit'e süreç istisnası verildi.
Bu, lisans veya referans doğrulamasının tamamlandığı anlamına gelmez.
`data/kaynaklar.*` ve `PLAN.md` bu ara commit'te değiştirilmez. Nihai 20 etiket
deneyi ve kütüphane seçimi açık kalır.
