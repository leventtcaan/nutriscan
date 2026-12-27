# Etiketleme: insanın yapacağı kısım

Programın ne kadar doğru okuduğunu ölçmek için önce paketlerde **gerçekte ne yazdığını** iki kişi birbirinden habersiz yazar.
Ne ölçüldüğü ve eşikler: [ön kayıt](../onkayit-uctan-uca.md). Komutlar depo kökünden koşulur.

```
kişi 1 ─ etiket-….json ─┐
                        ├─ compare ─ uzlasma.json ─ birlikte karar ─ finalize ─ referans.json ─ measure ─ rapor
kişi 2 ─ etiket-….json ─┘             (kappa burada)
```

## 1. Herkes tek başına (yaklaşık 10 içindekiler listesi var)
- **Bilgisayarda:** `eval/etiketleme/index.html` dosyasını çift tıkla.
- **Telefonda:** bilgisayarda `.venv/bin/python -m eval.kod label-server --lan`; yazdığı adresi aynı Wi-Fi'daki telefonda aç.
  Sunucu yalnız etiketleme sayfalarını ve listedeki fotoğrafları verir.

Cevaplar o tarayıcıda saklanır. Bitince "Dosyayı indir". Dosya ötekine gösterilmez, ikisi de bitince birlikte ortaya konur.
`tests/` ve `eval/okumalar/` içinde programın bu fotoğraflara verdiği cevaplar durur; etiketlemeden önce bakılmaz.

## 2. Karşılaştır ve uzlaş
```bash
.venv/bin/python -m eval.kod compare etiket-A.json etiket-B.json
```
Cohen kappa **uzlaşmadan önce** hesaplanır ve `eval/data/uzlasma.json` yazılır. İki kişi `uzlasma.html` sayfasında bu dosyayı açar;
yalnız farklar sorulur. İnen `uzlasma-bitti.json` ile:
```bash
.venv/bin/python -m eval.kod finalize uzlasma-bitti.json
```

## 3. Ölç
```bash
.venv/bin/python -m eval.kod measure --include-drafts
```
Kurallar henüz etkin olmadığı için `--include-drafts` gerekir; rapor adına `-taslak` eklenir. Referans yoksa "henüz etiketlenmedi" der.

## Yeni fotoğraf ve yeni okuma
- Saha fotoğrafları: paket başına bir klasör (`…/p01/1.jpg`), klasör deponun içinde; `python -m eval.kod photos --add <üst klasör>`.
  Liste değişince eski cevap dosyaları kabul edilmez; bu bilerek böyle.
- Mac okuması: `python -m eval.kod read-mac` (Xcode ve Node 22.15+ gerekir).
- iOS okuması: `python -m eval.kod import-ios <döküm.json> --environment "iOS 18.6, iPhone …"`.

## Şu an elimizde olan
| | Paket |
|---|---|
| Fotoğraf | 20 |
| Etiketlemeye girmesi beklenen (ilk bakış; kararı iki kişi verir) | 10 |
| Mac okuması olan | 20 |
| iOS 18.1 simülatörü okuması olan | 9; bunların 6'sı gıda. `resim_1`, `16`, `19`, `20` henüz okutulmadı |
