# Etiketleme: iki model yazar, bir kişi çözer

Programın ne kadar doğru okuduğunu ölçmek için önce paketlerde ne yazdığı bilinmeli. İki yapay zekâ modeli (Claude ve Codex) fotoğraflara
birbirinden ve programdan habersiz bakar. Anlaştıkları yer referanstır; ayrıştıkları yer ölçüme girmez, en önemli 15'i bir kişiye sorulur.
**Bu referans "insan etiketli" değildir**; her raporda böyle yazar. Kurallar ve eşikler: [ön kayıt](../onkayit-uctan-uca.md).

```
karışık adlı fotoğraflar + tarif.md ─┬─ Claude ─ a.json ─┐ (karmalar yazılır)
                                     └─ Codex  ─ b.json ─┴─ compare ─ kayit.json ─┬─ measure ─ rapor
                                                                                  └─ decision-page ─ karar.html ─ kararlar.json ─┘
```

`D` depoya girmeyen çalışma klasörüdür (ör. `plan/defter/veri/etiket-olcum/off`). Komutlar depo kökünden, `.venv/bin/python -m eval.kod …`:

| Adım | Komut |
|---|---|
| Fotoğraf listesi (dosya = paket; alt klasör = çok fotoğraflı paket) | `photos <klasör> --set off --out D/liste.json` |
| Mac okuması | `read-mac --list D/liste.json --readings D/okumalar` |
| iOS okuması | `import-ios <döküm.json> --list D/liste.json --readings D/okumalar --environment "iOS 18.1 simülatörü"` |
| Karşılaştırma ve kappa | `compare a.json b.json --names adlar.json --who Claude Codex --list D/liste.json --out D/kayit.json` |
| Kişiye soru sayfası | `decision-page D/kayit.json --list D/liste.json --readings D/okumalar --out D/karar.html` |
| Ölçüm | `measure D/kayit.json --list D/liste.json --readings D/okumalar --include-drafts --out D/rapor [--decisions kararlar.json]` |

- **Körlük:** etiketleyiciye yalnız karışık adlı fotoğraflar ve [tarif.md](tarif.md) verilir. Bu projenin okumalarını görmüş bir oturum etiketleyemez.
- `karar.html` tek dosyadır, telefonda da açılır; cevap için "Dosyayı indir" ya da "Kopyala".
- Bayraksız ölçüm, halka açık sunucunun cevabını sınar: yalnız iki kişinin onayladığı kurallar **ve sözlük satırları**. `--include-drafts` ikisinin taslaklarını da açar; rapor adına `-taslak` eklenir. Hangisi olduğu raporda yazar.
- **Open Food Facts seti:** `python -m eval.kod.off_photos <döküm satırları> <klasör>`. Fotoğraflar CC BY-SA; depoya girmez, kaynak sayfaları `liste-off.json`'dadır.
