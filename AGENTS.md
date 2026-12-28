# AGENTS.md — NutriScan

Bu dosyayı ekibin üç agent'ı (Claude Code, Codex, Antigravity) okur. Kısa tutulur; ayrıntı karar belgesindedir.

## Önce oku
- **[docs/mimari-karar-belgesi.md](docs/mimari-karar-belgesi.md)** — projenin tek doğruluk kaynağı. Akış, kararlar (K1–K13),
  veri şeması, kaynaklar. Burada yazmayan bir mimari karar verme; kullanıcıya sor.
- **[PLAN.md](PLAN.md)** — şimdiki durak ve içindeki işler. Plan yalnız bir sonraki durağa kadar yapılır.
- **[docs/tasarim/](docs/tasarim/README.md)** — başvuru belgesi; baştan sona okunması gerekmez. İşin değdiği bölüme bak. Servise ya da
  kurallara dokunuyorsan kural motoru değişmezlerini (06 §2) mutlaka oku. Karar belgesiyle çelişirse karar belgesi kazanır.
- Araştırma notları: `docs/arastirma/`. Toplantı kayıtları: `toplanti/`. `toplanti/arsiv-eski-yon/` ve `docs/arsiv/` karar kaynağı değildir.

## Ekip
Levent (Claude Code) · Hilal (Codex) · Ozan (Antigravity). Alan sahipliği karar belgesi §8'de.

## Bir iş nasıl yapılır
1. **Neyi:** [PLAN.md](PLAN.md)'deki şimdiki duraktan bir iş al. "Demodan sonra" listesindeki işlere kendiliğinden başlama.
2. **Önce bak:** `git pull`; aynı iş için açık PR ya da dal var mı (`gh pr list`). Varsa kişiye söyle.
3. **Dal aç:** `<isim>/<n>-<kisa-konu>`.
4. **Önce test:** beklenen davranışı teste çevir, kırmızı yandığını gör, sonra kodu yaz. Sonuç değişiyorsa `tests/golden/` aynı
   commit'te, nedeni yazılarak güncellenir.
5. **Kontrol et:** `.venv/bin/python -m unittest discover -s tests` ve uygulamaya dokunduysan `cd app && npx tsc --noEmit && npx jest`.
6. **PR aç:** gövdede **Ne · Neden · Nasıl doğrulandı · Dikkat**. PLAN'daki kutuyu aynı PR'da işaretle.
7. **Birleştirme kişinin kararıdır:** CI yeşilken kişi "birleştir" der. Kişinin kalıcı talimatı da buna sayılır.

Nasıl yapılacağına (kütüphane, dosya düzeni, desen) işi yapan karar verir; nedenini PR'da bir cümleyle yazar.
Yalnız şunlarda dur ve sor: kırmızı çizgiler, karar belgesindeki bir kararın değişmesi, `docs/tasarim/openapi.yaml`'ın kırıcı
değişmesi, başkasının başladığı iş.

**Kural içeriği değişirse** (sonuç, hedef, bağımlılık) PR gövdesinde değişen sonuçlar önce → sonra listelenir ve
`python -m nutriscan.kb validate` koşulur.

## Arayüz
Görünüm ve akış için tek kaynak **[docs/prototip/](docs/prototip/README.md)**. Ekran eklerken ya da değiştirirken oradaki
"Tasarım rehberi" sayfasına uy; farklı bir şey gerekiyorsa önce prototipi değiştir.

## Kırmızı çizgiler
1. **Sağlık durumuna ilişkin sonucu yalnız gözden geçirilmiş kural tablosu belirler.** Qdrant yalnız eşleşme
   adayı üretir; CTD/JECFA araştırma bilgisidir. LLM ve diğer araçlar kaynaklı kural araştırması/taslağına
   yardımcı olabilir; iki ekip üyesi bağımsız doğrulamadan satır etkinleştirilmez. Qdrant, CTD, JECFA ve LLM
   sonucu bağımsız belirleyemez. LLM yapılandırılmış sonucu anlatabilir; sonucu değiştiremez.
2. Sonuç dört durumdan biridir: **Uygun değil · Dikkat · Engel bulunmadı · Doğrulanamadı.** "Güvenli", "zararlı",
   "tetikler", "tedavi", "önler" yok; teşhis yok.
3. **Belirsizlik riski yalnız artırır:** eşleşme eşik altı, veri eksik ya da kural yoksa sonuç "Doğrulanamadı". Tahmin yok.
4. **Kimyasala inme kuralı:** bir ifade ancak etiket tek bir maddeyi adıyla söylüyorsa kimyasala bağlanır. Sınıf, karışım ve
   hammadde olduğu seviyede kalır. Etikette yazmayan miktar uydurulmaz.
5. **Kaynak, sayı, sürüm, API uydurma yok.** Resmî kaynaktan doğrula; doğrulayamazsan `[..]` bırak ve söyle.
6. Sağlık profili, kişi bilgisi, taranan etiket metni ve fotoğraf sunucuda saklanmaz. Tek istisna: hiçbir yerde bulunamayan paketin ürün bilgisi
   (ad, içindekiler, besin değerleri), kimin sorduğu yazılmadan saklanabilir (Ö-28). Sır (anahtar, parola, token) repoya, koda, loga girmez.
7. Lisans: her veri kaynağının lisansı `data/kaynaklar.md`'de kayıtlı olmadan veri repoya girmez. FooDB kullanılmaz (CC BY-NC).

## Çalışma
- Commit: Conventional Commits, İngilizce başlık. **Commit ve PR'da AI imzası ve araç adı yok.**
- Dil: kod ve tanımlayıcılar İngilizce; dokümanlar ve arayüz metni Türkçe.
- Karar belgesine öneri en fazla 3 cümledir ve `docs/tasarim/12-karar-onerileri.md`'ye yazılır.
