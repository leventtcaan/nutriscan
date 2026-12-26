# GitHub'ın 36 bağımlılık uyarısı

27 Aralık 2026. **Telefondaki uygulamayı etkileyen uyarı bulunmadı.** 34 uyarı uygulamanın derleme araçlarında, 2'si eski bir deney klasöründe.

**Nasıl bakıldı:** iOS için JavaScript paketi çıkarıldı ve içindeki 1.103 dosyaya bakıldı. GitHub hepsini "runtime" diye etiketliyor, çünkü Expo
derleme araçlarını da normal bağımlılık olarak kuruyor.

| Paket | Uyarı | Telefona giriyor mu? | Karar |
|---|---|---|---|
| `tar` | 22 | Hayır. Expo'nun kendi proje şablonunu açar | **Bekle.** 8 sürümü `expo prebuild`'i bozuyor (`extract needs input or file`) |
| `image-size` | 2 | Hayır. Derlemede bizim resimlerin boyutunu okur | **Bekle.** 2 sürümü iOS paketlemesini bozuyor |
| `decode-uri-component` | 2 | **Evet**, ama açıklı işlev çağrılmıyor: `expo-router` yalnız `query-string`'in `stringify` işlevini kullanıyor, açık `parse` tarafında | **Bekle.** Düzeltilmiş sürüm yalnız ESM; `query-string` 7 onu `require` ile yüklüyor |
| `postcss` | 4 | Hayır. Web stilleri için | Yükseltilebilir |
| `minimatch` · `glob` · `semver` | 2 · 1 · 1 | Hayır | Yükseltilebilir |
| `minimatch` (`app/experiments/expo-text-extractor`) | 2 | Hayır. Bitmiş deney | Klasör silinince kapanır |

Bekleyenlerin kalıcı çözümü Expo'yu yükseltmek; o da Xcode'u yükseltmeye bağlı. Bekleyenlerin riski: saldırganın derleme yapılan
bilgisayara kötü bir arşiv ya da resim sokabilmesi gerekir. Bu araçlar yalnız npm'den gelen Expo şablonunu ve depodaki kendi resimlerimizi okuyor.

`npm audit` ayrıca `parse5` için uyarıyor; o da yalnız testte kullanılıyor.

## Yükseltilebilen 8 uyarı
Hepsi dolaylı paket olduğu için yalnız kilit dosyasıyla yükseltilemiyor; `app/package.json`'a şu blok gerekiyor. Dosya ekranlar oturumunun olduğu
için bu değişiklik **yapılmadı**:

```json
"overrides": {
  "glob@^13.0.0": "14.0.6",
  "minimatch@^9.0.0": "11.0.10",
  "minimatch@^10.0.0": "11.0.10",
  "minimatch@^11.0.0": "11.0.10",
  "postcss": "8.5.23",
  "semver@~7.6.3": "7.8.6"
}
```

Kopyada denendi: `tsc` temiz, `jest` 429/429, `expo prebuild` ve iOS paketi çıkıyor, **paketin baytları yükseltmeden öncekiyle aynı**. Yani
telefondaki uygulama değişmiyor. Eklerken: `package-lock.json`'dan `node_modules/expo/node_modules/minimatch` girdisi silinip `npm install`
çalıştırılmalı, yoksa npm eski sürümü tutuyor.

**Ders:** `tar` 8 ile `tsc` ve bütün testler yeşildi, ama `expo prebuild` çalışmıyordu. Derleme aracı yükseltilince derlemenin kendisi de denenmeli.
