# GitHub'ın 36 bağımlılık uyarısı

27 Aralık 2026. **Telefondaki uygulamayı etkileyen uyarı bulunmadı.** 34 uyarı uygulamanın derleme araçlarında, 2'si eski bir deney klasöründe.

**Nasıl bakıldı:** iOS için JavaScript paketi çıkarıldı ve içindeki 1.103 dosyaya bakıldı. GitHub hepsini "runtime" diye etiketliyor, çünkü Expo
derleme araçlarını da normal bağımlılık olarak kuruyor.

| Paket | Uyarı | Telefona giriyor mu? | Karar |
|---|---|---|---|
| `tar` | 22 | Hayır. Expo'nun kendi proje şablonunu açar | **Bekle.** 8 sürümü `expo prebuild`'i bozuyor (`extract needs input or file`) |
| `image-size` | 2 | Hayır. Derlemede bizim resimlerin boyutunu okur | **Bekle.** 2 sürümü iOS paketlemesini bozuyor |
| `decode-uri-component` | 2 | **Evet**, ama açıklı işlev çağrılmıyor: `expo-router` yalnız `query-string`'in `stringify` işlevini kullanıyor, açık `parse` tarafında | **Bekle.** Düzeltilmiş sürüm yalnız ESM; `query-string` 7 onu `require` ile yüklüyor |
| `postcss` · `semver` | 4 · 1 | Hayır. Web stilleri, sürüm karşılaştırma | **Yükseltiliyor** (#108) |
| `minimatch` · `glob` | 2 · 1 | Hayır | **Bekle.** Büyük sürüm atlamak gerekiyor; kopyada sorunsuzdu |
| `minimatch` (`app/experiments/expo-text-extractor`) | 2 | Hayır. Bitmiş deney | Klasör silinince kapanır |

Bekleyenlerin kalıcı çözümü Expo'yu yükseltmek; o da Xcode'u yükseltmeye bağlı. Bekleyenlerin riski: saldırganın derleme yapılan
bilgisayara kötü bir arşiv ya da resim sokabilmesi gerekir. Bu araçlar yalnız npm'den gelen Expo şablonunu ve depodaki kendi resimlerimizi okuyor.

`npm audit` ayrıca `parse5` için uyarıyor; o da yalnız testte kullanılıyor.

## Yükseltme kararı
Hepsi dolaylı paket olduğu için `app/package.json`'da `overrides` bloğu gerekiyor. Karar: yalnız **büyük sürüm atlatmayanlar** girer
(`postcss` 8.5.23, `semver` 7.8.6; 5 uyarı), ayrı PR #108. `glob` 14 ve `minimatch` 11 kopyada `tsc`, `jest`, `expo prebuild` ve iOS paketiyle
sorunsuz denendi, ama büyük sürüm oldukları için bekliyor.

**Ders:** `tar` 8 ile `tsc` ve bütün testler yeşildi, ama `expo prebuild` çalışmıyordu. Derleme aracı yükseltilince derlemenin kendisi de denenmeli.
