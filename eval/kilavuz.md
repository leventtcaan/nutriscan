# Etiketleme kılavuzu — bir ifadeye doğru cevap nasıl yazılır

> Sürüm: **taslak v0.1** (29 Kasım 2026). Durum: Levent + Ozan onayı bekliyor (#22). Önce geliştirme kümesinin
> 50 ifadesinde denenir, kappa ve uyuşmazlıklar okunup kılavuz düzeltilir, sonra **dondurulur** (09 §3). Dondurulduktan
> sonra kural değişirse sürüm artar ve önceki etiketler yeni sürümle yeniden gözden geçirilir.

Bu kılavuz eşleme sınavının (#33) doğru cevaplarını yazmak içindir. Etiketleyici, **etikette yazanın sözlükteki
hangi kavrama karşılık geldiğini** işaretler. Sağlık sonucu, kural ya da "zararlı mı" sorusu burada sorulmaz.

## 1. Bir kaydın alanları
Her ifade `eval/data/ifadeler.jsonl` dosyasında bir satırdır (biçim: `docs/tasarim/09-degerlendirme-protokolu.md` §3).
Etiketleyici yalnız kendi alanını doldurur:

```json
"annotator_1": {"concept_id": "en:wheat-glucose-syrup", "status": "eslesti", "note": ""}
```

| Alan | Ne yazılır |
|---|---|
| `status` | `eslesti` · `taksonomide_yok` · `belirsiz` (aşağıda §3) |
| `concept_id` | `eslesti` ise sözlükteki kimlik (`data/sozluk/kavram.csv` ilk sütunu); diğer iki durumda boş |
| `note` | Kısa gerekçe. Kararı bir kurala dayandırdıysan kuralın numarasını yaz (ör. "K-3"). |

- İki etiketleyici **birbirini görmeden** çalışır. Diğerinin cevabına, sistemin çıktısına ya da ürünün sağlık
  sonucuna bakılmaz. Sistemin önerisini görmek cevabı sisteme yaklaştırır; ölçüm bozulur.
- `raw` metin **düzeltilmez**. Yazım hatası da gerçek veridir (§4 K-7).
- Kimliği sözlükte ara (`grep '^en:wheat-flour,' data/sozluk/kavram.csv`); bulamadığın kimliği **uydurma**.

## 2. Karar sırası (her ifade için yukarıdan aşağı)
1. Metin bir bileşen ya da katkı mı? Değilse (başlık, miktar, talimat, "İçindekiler:") → `belirsiz`, not: "bileşen değil".
2. Etiket tek bir maddeyi **adıyla ya da E-numarasıyla** söylüyor mu? → o maddenin kavramı (K-1).
3. Söylemiyorsa: etikette yazan **seviyede** (sınıf, karışım, hammadde) bir kavram var mı? → o kavram (K-2).
4. Parantez içinde köken/tür bilgisi varsa ve sözlükte o kökene özgü kavram varsa → özgü kavram (K-3).
5. Sözlükte etiketteki seviyede kavram yoksa → `taksonomide_yok` (K-5). Üst kavrama kaçma.
6. İki farklı okumanın ikisi de makulse → `belirsiz` (K-6).

## 3. Üç durum
- **`eslesti`**: etiketteki ifade sözlükteki bir kavramla **aynı şeyi** söylüyor. Daha genel ya da daha özel değil.
- **`taksonomide_yok`**: ifade açık ve tek anlamlı, ama sözlükte o seviyede kavram yok. Bu sınavda "doğru cevap
  sistemin cevap vermemesi" demektir; eksik sözlük satırı ayrıca not edilir.
- **`belirsiz`**: ifadenin ne olduğu metinden çıkarılamıyor (kesik OCR, iki anlamlı kısaltma) ya da bileşen değil.
  Belirsiz kayıtlar metriklere girmez, ayrı sayılır (09 §4). "Emin değilim" demek için değil, metnin kendisi
  belirsiz olduğunda kullanılır.

## 4. Kurallar ve örnekler
Örneklerdeki kimliklerin hepsi `data/sozluk/kavram.csv`'de var (29 Kas kontrolü).

**K-1 · Kimyasala yalnız etiket adıyla söylüyorsa inilir** (karar belgesi K4, kırmızı çizgi 4).

| Ham ifade | Cevap | Neden |
|---|---|---|
| `renklendirici (E102)` | `eslesti` · `E102` | E-numarası tek maddeyi adlandırıyor; işlev adı ("renklendirici") yalnız bilgi. |
| `tartrazin` | `eslesti` · `E102` | Maddenin adı. |
| `sitrik asit` | `eslesti` · `E330` | Maddenin adı. |
| `emülgatör` | `eslesti` · `en:emulsifier` | Yalnız sınıf adı; hangi madde olduğu yazmıyor. E322, E471 **tahmin edilmez**. |
| `renklendirici` | `eslesti` · `en:colour` | Sınıf. |

**K-2 · Etiketin seviyesinde kal: sınıf sınıf, karışım karışım, hammadde hammadde.**

| Ham ifade | Cevap | Neden |
|---|---|---|
| `glikoz şurubu` | `eslesti` · `en:glucose-syrup` | Karışım; içindeki şekerlere (glikoz, maltoz) inilmez. |
| `buğday unu` | `eslesti` · `en:wheat-flour` | Hammadde; `en:wheat` ya da "gluten" değil. |
| `bitkisel yağ` | `eslesti` · `en:vegetable-oil` | Hangi bitki olduğu yazmıyor; palm **tahmin edilmez**. |
| `süt tozu` | `eslesti` · `en:milk-powder` | Hammadde; `en:lactose`'a inilmez. |
| `aroma` / `aroma verici` | `eslesti` · `en:flavouring` | Sınıf. |

**K-3 · Parantez içindeki köken/tür bilgisi kavramı daraltır (sözlükte özgü kavram varsa).**

| Ham ifade | Cevap | Neden |
|---|---|---|
| `glikoz şurubu (buğday)` | `eslesti` · `en:wheat-glucose-syrup` | Köken yazıyor ve özgü kavram var (09 §3 örneği). |
| `bitkisel yağ (palm)` | `eslesti` · `en:palm-oil` | Tür yazıyor. |
| `nişasta (buğday)` | `eslesti` · `en:wheat-starch` | Köken yazıyor. |
| `mısır nişastası` | `eslesti` · `en:corn-starch` | Köken adın içinde. |

Parantez **bileşen listesi** ise (`çikolata (şeker, kakao yağı, süt tozu)`) daraltma yapılmaz: baş ifade (`çikolata` →
`en:chocolate`) ve parantezdeki her bileşen ayrı kayıttır.

**K-4 · İşlev + madde birlikte yazıyorsa madde etiketlenir.** `emülgatör (soya lesitini)` → `en:soya-lecithin`.
`koruyucu (E220)` → `E220`. İşlev adı tek başına geçiyorsa K-1'deki sınıf kuralı uygulanır.

**K-5 · Sözlükte o seviyede kavram yoksa `taksonomide_yok`; üst kavrama ya da kardeş kavrama kaçılmaz.**
Örnek: `üzüm pekmezi` → `taksonomide_yok`, not: "en yakın: en:molasses (şeker kamışı/pancar melası, farklı
ürün)". Sözlükte `en:molasses` var, `en:grape-molasses` yok (29 Kas kontrolü). Gerekçe: "yakın" bir kavram seçmek
sistemin yanlış eşleşmesini doğru saydırır. Tek istisna: yalnız yazım/sunum farkı olan sıfatlar
(`toz şeker` → `en:sugar`, `iyotlu tuz` → `en:salt`). Bu istisnaya giren her sıfatı nota yaz; deneme turunda
listeyi birlikte netleştiriyoruz.

**K-6 · Ne zaman `belirsiz`.** OCR metni kesmiş (`buğ... unu`), kısaltma iki şeye gidebiliyor (`MSG`, sözlükte
iki aday varsa), ifade bileşen değil (`%12`, `İçindekiler:`, `serin yerde saklayınız`). "Bilmiyorum" ile
"belirsiz" farklıdır: sözlükte arayıp bulamadığın açık bir bileşen `taksonomide_yok`'tur.

**K-7 · Yazım hatası ve OCR hatası düzeltilmeden eşlenir, okunabiliyorsa.** `bugday unuu` → `eslesti` ·
`en:wheat-flour`, not: "yazım hatası". Okunamıyorsa K-6.

**K-8 · Dil.** İngilizce ifade (`wheat flour`) Türkçe gibi eşlenir. Etikette iki dil yan yanaysa her biri ayrı
kayıttır; ikisine aynı cevap yazılır.

**K-9 · "İçerebilir" ve beyanlar.** `eser miktarda süt içerebilir` cümlesindeki `süt` bir ifadedir → `en:milk`;
"içerebilir" bağlamı eşlemeyi değiştirmez (motor bunu ayrıca okur). `glutensiz` gibi beyanlar bileşen değildir
→ `belirsiz`, not: "beyan".

## 5. Tabaka (etiketlemeden önce, ham metne bakarak; 09 §2)
`tr_ad` (Türkçe bileşen adı) · `e_kodu` (E-numarası geçiyor) · `bilesik` (parantezli ya da "sınıf: madde") ·
`ingilizce` · `ocr_hatali` (okunur ama bozuk) · `sozluk_disi_aday` (ön kontrolde taban yöntem bulamadı).
Birden çok tabakaya uyuyorsa yukarıdaki sıradaki **son** uygun tabaka seçilir.

## 6. Uyuşmazlık ve hakem
- Kappa, `status` + `concept_id` birleşik etiketi üzerinden, düzeltme yapılmadan raporlanır; hedef ≥ 0,80 (09 §3).
- Uyuşmazlıkta iki etiketleyici notlarını okur; uzlaşırlarsa `gold.resolution = "uzlasma"`, uzlaşamazlarsa üçüncü
  üye hakem olur (`"hakem"`). Uyum varsa `"uyum"`.
- Uzlaşma sırasında kılavuzun bir kuralı yetersiz kaldıysa kural düzeltilir ve **o kurala dayanan bütün kayıtlar**
  yeniden gözden geçirilir; tek kayıt için istisna yazılmaz.

## 7. Deneme turu (dondurmadan önce)
1. Geliştirme kümesinden 50 ifade, iki kişi, birbirini görmeden.
2. `PYTHONPATH=service .venv/bin/python -m eval.kod agreement eval/data/ifadeler.jsonl` ile kappa; uyuşmazlıklar
   kural numarasıyla (not alanı) listelenir.
3. K-5 istisna listesi ve belirsiz/taksonomide_yok sınırı birlikte netleştirilir.
4. Kılavuz `v1.0` olarak dondurulur; tarih ve karma `eval/` raporlarına yazılır.
