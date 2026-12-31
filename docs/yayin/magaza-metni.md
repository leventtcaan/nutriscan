# App Store metni (taslak)

Yayımlanmadı. Sınırlar Apple'dan: [ad ve alt başlık 30](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/)
karakter; [tanıtım metni 170, açıklama 4000 karakter, anahtar kelimeler 100 bayt](https://developer.apple.com/help/app-store-connect/reference/platform-version-information).
`tests/test_yayin_magaza.py` uzunlukları ve kullanılmayacak kelimeleri denetler.

<!-- Başlıkların altındaki bloklar testle okunur; başlık adlarını değiştirme. -->

## Ad
```text
NutriScan: Etiket Okuyucu
```
Adın App Store'da boş olup olmadığına ve marka çakışmasına **bakılmadı**.

## Alt başlık
```text
İçindekileri senin için okur
```

## Tanıtım metni
```text
Paketin arkasını çek. Senin için önemli kelimeyi paketin üstünde gösterelim, nedenini ve kaynağını yazalım. Emin olmadığımızda bunu söyleriz.
```

## Açıklama
```text
Paketin arkasındaki küçük yazıyı okumak zor. Hangi kelimenin senin için önemli olduğunu bilmek daha da zor.

NutriScan içindekiler listesini telefonunda okur, seçtiğin sağlık durumuyla ilgili kelimeleri paketin üstünde işaretler ve nedenini gösterir.

NASIL ÇALIŞIR
• Kimin için baktığını ve neye dikkat ettiğini seç.
• Paketin arkasını çek ya da içindekileri elle yaz.
• Sonucu gör: Uygun değil, Dikkat, Engel bulunmadı ya da Doğrulanamadı.
• "Neden?" de: hangi kelime, hangi kural, hangi kaynak.

TAHMİN ETMEZ
Yazı okunamadıysa, bir madde tanınmadıysa ya da o konuda kuralımız yoksa sonuç "Doğrulanamadı" olur. Yapay zekâ sonuç vermez ve sonucu değiştiremez.

VERİLERİN
• Etiketin yazısı telefonunda okunur.
• Listemizde olmayan bir paketin fotoğrafı, yalnız izin verirsen, okunması için bir yapay zekâ hizmetine (DeepSeek, Çin) gider. Biz saklamayız, o hizmet saklayabilir.
• Bulamadığımız ürünün adı ve tanımadığımız kelimeler de aynı hizmete sorulur. Sağlık durumun ve adın ona hiç gitmez.
• Yazdığın ad telefonunda kalır.
• Okunan metin, onayladığın sayılar ve seçtiğin durumlar sonucu hesaplamak için sunucumuza gider ve saklanmaz.
• Hesap açmak gerekmez. Reklam ve izleme yok.

BİLMEN GEREKENLER
• Yalnız pakette yazana bakar. Yazmayan bir şeyi, üretimdeki bulaşmayı ya da miktarı bilemez.
• Tıbbi tavsiye vermez. Sağlığınla ilgili kararlardan önce hekimine ya da diyetisyenine danış.
• İnternet bağlantısı gerekir.
```

## Anahtar kelimeler
```text
içindekiler,gluten,laktoz,alerjen,gıda,etiket,çölyak,şeker,tuz,katkı,ürün,market
```

## Diğer alanlar
| Alan | Öneri | Neden |
|---|---|---|
| Birincil kategori | Yiyecek ve İçecek | Uygulama etiket okuyor. "Tıp" ya da "Sağlık ve Fitness" seçilirse [tıbbi cihaz beyanı](https://developer.apple.com/help/app-store-connect/manage-app-information/declare-regulated-medical-device-status) gerekir (AB, Birleşik Krallık, ABD) |
| Fiyat | Ücretsiz | Karar kişinin |
| Ülke | Yalnız Türkiye | Kurallar Türk Gıda Kodeksi'ne, sözlük Türkçeye göre |
| Destek adresi | [..] | Zorunlu; gerçek iletişim bilgisi içermeli |
| Gizlilik politikası adresi | [..] | Zorunlu; metin [gizlilik-politikasi.md](gizlilik-politikasi.md) |

## Yayından hemen önce değişecekler
- Açıklama, yalnız **iki kişinin onayladığı** kuralların durumlarını ima etmeli. Bugün yalnız çölyak ve laktoz kuralları etkin; bu metin bugün yayımlanırsa
  uygulama her pakete "Doğrulanamadı" der ve metin doğru olmaz ([2.3: metin uygulamayı doğru anlatmalı](https://developer.apple.com/app-store/review/guidelines/)).
- "çölyak, gluten, laktoz, şeker, tuz" anahtar kelimeleri de aynı koşula bağlı.
- Dolap, aile, kart ve liste birleşip yayına girerse açıklamaya eklenir.
- İsabet ölçülmeden sayı ya da "doğru okur" gibi bir iddia yazılmaz.

## Ekran görüntüsü planı
Apple uygulamanın kullanılırken görünmesini ister, yalnız başlık resmi olmaz ([2.3.3](https://developer.apple.com/app-store/review/guidelines/)).
En az 1, en çok 10 görüntü; iPhone büyük ekran için 1320×2868, 1290×2796 ya da 1260×2736, saydamlık yok
([ölçüler](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)).

| # | Ekran | Üstündeki söz |
|---|---|---|
| 1 | Sonuç, kelime paketin üstünde işaretli | Önemli kelimeyi göster |
| 2 | Kamera, etiketi okurken | Paketin arkasını çek |
| 3 | "Neden?", kaynağıyla | Nedenini ve kaynağını gör |
| 4 | "Doğrulanamadı" sonucu | Emin değilse söyler |
| 5 | Kimin için, neye dikkat | Kime baktığını seç |
| 6 | "Verilerim" | Fotoğrafın telefonunda kalır |

- "Kurallar ekip onayında" bandı olan deneme derlemesinden görüntü alınmaz; onaylı kurallarla alınır.
- Paketlerde marka görünmesin: başkasının markası ve ambalaj tasarımı için iznimiz yok. Kendi hazırladığımız örnek etiket kullanılır.
- `app.json` iPad'i destekliyor (`supportsTablet: true`), bu yüzden 13 inç iPad görüntüsü de zorunlu olur. iPad'de hiç denenmedi.
  **Öneri:** ilk sürümde `false` yapılsın.
