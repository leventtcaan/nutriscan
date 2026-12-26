# Demo kiti

Süre 6 dakika. Tek hikâye: gerçek bir paketi çekeriz, uygulama sorun olan kelimeyi paketin üstünde gösterir.

## Bir gün önce
1. iPhone'u kabloyla bağla. Telefonda Ayarlar → Gizlilik ve Güvenlik → Geliştirici Modu açık olsun.
2. `./demo/telefona-kur.sh`. İlk seferde Xcode'da Team seçilir, sonra komut yeniden çalıştırılır. Ücretsiz Apple hesabında uygulama
   **7 gün** açılır.
3. Üç dört paketi **aynı telefonla** dene. İşe yarayanların fotoğrafını galeride bırak.

| Paket | Ne göstermeli? |
|---|---|
| Buğday unu yazan bir gofret ya da bisküvi | Uygun değil, kelime işaretli |
| "Glutensiz" yazmayan mısır ya da pirinç ürünü | Doğrulanamadı: tahmin etmiyor |
| Üstünde "glutensiz" yazan bir ürün | Engel bulunmadı |
| "Süt içerebilir" yazan bitter çikolata | Laktoz için Dikkat |

## Demo günü
1. Telefon ve Mac **aynı ağda** olsun. Okul ağı cihazları birbirinden ayırabilir; o zaman telefonun Kişisel Erişim Noktası'nı aç,
   Mac'i ona bağla. Uygulama Mac'i adıyla bulur, yeniden kurmak gerekmez.
2. `./demo/baslat.sh`. Kendini sınar; "DEMOYA ÇIKMA" derse çıkma.
3. Telefonda Safari'den ekranda yazan `/healthz` adresini aç. Uygulama ilk açılışta "yerel ağ" izni ister, izin ver.
4. Bir paketi baştan sona dene. Rahatsız Etme'yi aç.

## Akış
| Süre | Ne olur? |
|---|---|
| 0:40 | Rafın önündeki anne. Paketi danışmana ver: "Gluten var mı, bulabilir misiniz?" |
| 0:30 | Elif, çölyak |
| 1:00 | Çek. "Yazı telefonda okundu, fotoğraf buradan çıkmadı" |
| 1:00 | İşaret, neden, yönetmelik maddesi |
| 1:00 | "Doğrulanamadı" çıkan paket |
| 0:30 | Dolaba koy |
| 1:20 | Neyi bilmiyoruz: kurallar ikinci onayı bekliyor, isabet ölçülmedi |

## Bozulursa
| Belirti | Yap |
|---|---|
| "Bağlantı yok" | Aynı ağ mı, `baslat.sh` açık mı bak. "Tekrar dene" kaldığı yerden devam eder |
| Fotoğraf okunmuyor | Galerideki denenmiş fotoğraf |
| Okuma hiç çalışmıyor | "Elle yaz" |
| Telefon tamamen bozuk | Mac'te simülatör: `cd app && EXPO_PUBLIC_API_URL=http://localhost:8000 EXPO_PUBLIC_TEST_RULES=1 npx expo run:ios --configuration Release` |
| Danışmanın getirdiği paket tanınmıyor | Devam et: neyi tanımadığını göster. En iyi an bu olabilir |

**Mutlaka söylenecek:** bu sonuçlar taslak kurallarla. Ürün modunda iki kişi onaylamadan her sonuç "Doğrulanamadı" olur.
