# OCR denemeleri — #28

Bu klasör, #28 kapsamında yapılan OCR kurulumlarını, ilk karşılaştırmaları ve
20 görsellik Cloud Vision testinin ham sonuçlarını içerir. Her araç kendi
klasöründe ve kendi bağımlılıklarıyla çalışır. Güncel durum: **16 Aralık 2026**.

**#28 nihai seçimi: Google Cloud Vision API / DOCUMENT_TEXT_DETECTION / auto.**
Ozan, ilk karşılaştırmalar ve 20 görsellik Cloud Vision çıktıları sonrasında
bu hizmetle devam edilmesini seçti. [Karar kaydı](../../docs/arastirma/ocr-deneme.md)
gerekçeyi, eksik doğruluk ölçümlerini ve mevcut cihaz içi OCR kararından ayrılmayı
açıklar. Ana uygulamaya entegrasyon #36 kapsamındadır.

```text
app/experiments/
  PROTOCOL.md                 Ortak ön protokol
  resimler/                   resim_1–resim_20 adlı ortak test fotoğrafları
  expo-text-extractor/        Kamerayla fotoğraf çekip okuyan ayrı Expo deneme uygulaması
    results/                  Monster ve Eti gofret: iki ürünün ön denemeleri
  tesseract/                  Bilgisayarda yerel fotoğraf → Türkçe Tesseract
    results/                  Monster ve Eti gofret: iki ürünün ön denemeleri
  google-lens/                Yalnız manuel karşılaştırma; SDK/API entegrasyonu yok
    results/                  Eti gofret: bir manuel karşılaştırma kaydı
  google-cloud-vision/        Bilgisayarda Cloud Vision API ile toplu okuma
    results/
      README.md               20 görselin durum ve süre tablosu
      md/                     resim_1.md–resim_20.md: okunabilir kayıtlar
      json/                   resim_1.json–resim_20.json: ham metin ve ölçümler
```

- [Expo denemesi ve telefon bağlantısı](expo-text-extractor/README.md)
- [Tesseract kurulumu ve fotoğraf okuma](tesseract/README.md)
- [Ortak protokol](PROTOCOL.md)
- [Nihai seçim ve karar kaydı](../../docs/arastirma/ocr-deneme.md)
- [Expo ham çıktıları](expo-text-extractor/results/README.md)
- [Tesseract ham çıktıları](tesseract/results/README.md)
- [Google Lens manuel karşılaştırması](google-lens/README.md)
- [Google Cloud Vision kurulumu ve önizleme](google-cloud-vision/README.md)
- [Google Cloud Vision ham çıktıları](google-cloud-vision/results/README.md)

## Denemeler nasıl ilerledi?

İlk olarak cihaz içi OCR için `expo-text-extractor` denendi. Telefonda gerçek bir
ürünün etiketini doğrudan çekip okutabilmek için ana NutriScan uygulamasından
ayrı, APK olarak kurulabilen küçük bir Expo deneme uygulaması hazırlandı.
**Kamerayı aç → fotoğrafı çek → onayla** akışından sonra OCR otomatik çalışır;
aynı fotoğrafı farklı araçlarla karşılaştırmak için galeriden seçim de vardır.
Bu uygulama fotoğraf üzerinden okur; kamera açıkken sürekli video taraması yapmaz.
Android tarafında ML Kit, iOS tarafında Apple Vision kullanır; fiziksel telefon
denemeleri Oppo A72 / Android 11 üzerinde yapıldı. iOS ayrıca doğrulanmalıdır.

Monster ve Eti gofret denemelerinde Expo metnin büyük bölümünü okuyabildi,
ancak Türkçe karakterlerde, kelimelerde ve sayılarda belirgin hatalar görüldü.
Türkçe karakter doğruluğu önemli olduğu için alternatif olarak Tesseract'ın
Türkçe `tessdata_best` modeli bilgisayarda aynı görsellerle denendi. Bu ilk
denemelerde Tesseract metnin büyük bölümünü kaçırdı ve Expo'dan daha zayıf çıktı
verdi. Bu nedenle **Expo ve Tesseract iki ürünlük ön denemede bırakılarak başka
seçeneklere geçildi**; bu adaylar için 20 görsellik test yapılmadı. Sonuç
klasörlerinin daha az kayıt içermesinin nedeni budur. Bunlar bu fotoğraflar ve
denenen ayarlar üzerindeki gözlemlerdir; bütün etiketlerde geçerli bir doğruluk
ölçümü değildir.

Kullanıcının Google Lens ile yaptığı manuel gofret karşılaştırmasında daha iyi
metin elde edilmesi üzerine Cloud Vision API de denemeye eklendi. Lens klasörü
yalnız bu tek manuel çıktıyı içerir; bir Lens SDK/API uygulaması hazırlanmadı.
Cloud Vision ayrı bir hizmettir; Lens ile aynı motoru veya aynı sonucu
kullandığı varsayılmaz.

Cloud Vision'ın ilk iki üründe **kusursuz olmasa da daha iyi ve daha bütünlüklü
çıktı verdiği gözlemlendiği için**, genişletilmiş test bu araçla sürdürüldü.
`resimler/` altındaki **20 görselin tamamı** `DOCUMENT_TEXT_DETECTION` ve otomatik
dil ayarıyla, görsel başına bir istek olacak şekilde okundu. `resim_1` Monster,
`resim_2` Eti görselidir. Bu iki görsel de toplu testte yeniden okunduğundan
eski Cloud Vision ön kayıtları kullanıcı isteğiyle kaldırıldı; güncel sonuçlar
numaralı dosyalardadır.

## Araçları çalıştırma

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

Cloud Vision için kendi PowerShell terminalinizde:

```powershell
Set-Location C:\Users\Ozan\Desktop\NutriScan\nutriscan\app\experiments\google-cloud-vision
npm run preview:batch       # Ağ kullanmadan girdileri ve mevcut kayıtları kontrol et
& .\scripts\run-batch.ps1   # Gerekirse anahtarı gizli sor; eksik sonuçları oku
```

Başarılı kayıtları bulunan görseller yeniden gönderilmez. Her başarılı okuma
`results/md/` ve `results/json/` altına otomatik kaydedilir; genel tablo güncellenir.
API hatasında veya yarım kalmış istekte otomatik tekrar yapılmaz. Tek görsel
komutları ve ayrıntılar adayın kendi README'sindedir. Expo ve Tesseract'ın
ön deneme kayıtları ise paylaşılan çıktılardan elle oluşturulmuştur.

## Sonuçların kapsamı

Ham OCR metnine otomatik düzeltme uygulanmaz. JSON kayıtları yanıt metnini,
görsel dosyasını ve SHA-256 özetini, istek zamanlarını ve ağ dahil API süresini
tutar; API anahtarı kaydedilmez. Modeller, bağımlılıklar ve üretilmiş derlemeler
Git'e eklenmez.

Cloud Vision'da **20/20 başarılı API yanıtı**, 20 görselin hatasız okunduğu
anlamına gelmez. İnsan tarafından doğrulanmış referans metinler ve CER ölçümü
henüz yoktur; Türkçe karakter, eksik kelime ve miktar hataları ayrıca
değerlendirilmelidir. Adayların tamamı 20 görsel üzerinde denenmediğinden
bu kayıtlar eşit kapsamlı bir kütüphane karşılaştırması değildir. Bu sınırlara
rağmen kullanıcı Cloud Vision'ı seçmiştir; seçim CER ile kanıtlanmış bir
üstünlük olarak sunulmaz.

Cloud Vision gerçek okumada fotoğrafları Google'a gönderir; önizleme ve otomatik
testler göndermez. Ağ dahil API süreleri telefonun cihaz içi OCR süresiyle aynı
ölçüm değildir. Seçilen bulut hizmeti K10'daki cihaz içi OCR varsayımından ayrılır;
mimari değişiklik önerisi karar kaydındadır. Bu PR ana uygulamaya OCR eklemez.
`PLAN.md` içindeki #28, 20 görsel ve seçim kaydı tamamlandığı için işaretlendi;
CER, iOS ve üretim entegrasyonu tamamlanmış sayılmaz. Çalışma
`ozan/28-ocr-denemesi` dalında #28 kapsamında ilerler.
