# Servisi sunucuya kurmak

Hazır, ama **hiçbir yere kurulmadı**. Sunucu, alan adı ve ödeme kararı kişinindir.

## Bir sürümün yolculuğu

```mermaid
flowchart LR
  K[Kod birleşir] --> I["İmaj BİR kez üretilir<br/>ad = commit, kimlik = digest"]
  I --> S["staging<br/>kendi sunucusu, parolası, verisi"]
  S -- "insan dener:<br/>aynı imaj, aynı digest" --> P[production]
  P -. "--geri" .-> E[önceki imaj]
```

**Örnek.** Yeni sürümde bir hata var ve servis açılmıyor. `kur.sh` onu eskisinin *yanında* başlatır, hazır olmasını bekler, hazır olmaz. Vekil
sunucu hiç çevrilmediği için kullanıcı bir şey fark etmez. Bu olay her PR'da GitHub'da gerçekten yaşatılıyor: sürekli istek
gönderilirken iyi sürüm, bozuk sürüm ve geri alma denenir; tek bir istek bile başarısız olursa kontrol kırmızı yanar.

```mermaid
flowchart LR
  T[Telefon] -- HTTPS --> C[Caddy]
  C --> M["mavi: çalışan sürüm"]
  C -. "hazır olunca çevrilir" .-> Y["yeşil: yeni sürüm"]
  M & Y -. "yalnız okur" .-> V[("ürün verisi<br/>isteğe bağlı")]
```

## Kontrol listesi
Kutular kurulum günü sırayla işaretlenir.

### 1 · Ortamlar karışmasın
Ortam, aynı kodun ayrı ayarlarla çalıştığı yerdir.

| Ortam | Ne için | Kurallar | Kim görür |
|---|---|---|---|
| `local` | Geliştirme | Onaylı tablo ya da test | Geliştirici |
| `demo` | Danışmana gösterme | Taslak, her ekranda yazar | Aynı odadakiler ya da gizli adresi bilenler ([infra/demo](../../infra/demo/README.md)) |
| `staging` | Yayının provası | Yalnız onaylı | Ekip |
| `production` | Gerçek kullanım | Yalnız onaylı | Herkes |

- [ ] `.env` içinde `ORTAM` ve `ALAN_ADI` doğru
  - **Neden:** ayar kodda durursa her ortam için kodu değiştirmek gerekir, bir gün biri unutulur.
  - **Atlanırsa:** deneme sırasında silinen veri gerçek veri olur.
  - **Denetim:** `https://<adres>/healthz` yanıtında `"environment":"production"` yazar.
- [ ] Servis yanlış ayarla açılmıyor
  - **Neden:** açılmayan servis hemen fark edilir. Yanlış ayarla çalışanı kullanıcı fark eder.
  - **Atlanırsa:** ör. hız sınırı kapalı kalır, kimse bilmez.
  - **Denetim:** `tests/test_api_settings.py`. Kural listesi tek dosyada: `service/nutriscan/api/settings.py`.
- [ ] Taslak kural production'da açılamıyor
  - **Neden:** iki kişinin onaylamadığı kural sağlık sonucu veremez.
  - **Atlanırsa:** denenmemiş bir kural gerçek bir hastaya "Engel bulunmadı" der.
  - **Denetim:** aynı testte demo betiği production ayarıyla başlatılır ve reddedildiği görülür.
- [ ] Uygulama doğru adresle derlendi
  - **Neden:** adres uygulamanın içine gömülür, sunucudan düzeltilemez.
  - **Atlanırsa:** mağazadaki uygulama geliştiricinin bilgisayarını arar; düzeltmek yeni sürüm ve yeni inceleme ister.
  - **Denetim:** `APP_ENV=production` derlemesi `http`, yerel adres ya da taslak bayrağıyla durur (ayrı, taslak PR).

### 2 · Sırlar
- [ ] Parolalar yalnız sunucudaki `.env` dosyasında, `chmod 600`
  - **Neden:** depo herkese açık. Silinen parola da eski commit'lerde kalır.
  - **Atlanırsa:** botlar açık depolardaki parolaları arar.
  - **Denetim:** `sir-taramasi` iş akışı bütün geçmişi tarar. `kur.sh`, dosyayı başkaları okuyabiliyorsa durur.
- [ ] staging ve production'ın parolası ve veritabanı ayrı
  - **Neden:** staging daha gevşek korunur. Oradan sızan parola gerçek kapıyı açmamalı.
  - **Denetim:** servis, veritabanı adında başka ortamın adını görürse açılmaz. Parolaların farklı olduğunu kişi denetler.
- [ ] Parola yenileme bir kez denendi
  - **Nasıl:** `.env`'de yeni parola (`openssl rand -hex 24`), sonra `./kur.sh` **çalışan sürümün satırıyla** (`cat .surum`). Eskisi o an geçersiz olur.
  - **Ne zaman:** ekipten biri ayrılınca, bir sızıntı şüphesinde, yılda bir. Yenileme sırasında ürün önerisi birkaç saniye kapanabilir, etiket analizi sürer.

### 3 · Veritabanı (yalnız ürün verisi açılırsa)
Kişinin metni ve sağlık durumu hiçbir zaman buraya yazılmaz. Üç parola boşsa bu bölüm atlanır.
- [ ] Servis yalnız okuyabiliyor
  - **Neden:** servis ele geçirilirse bile veriyi silemesin.
  - **Atlanırsa:** tek bir açık bütün tabloyu götürür.
  - **Denetim:** prova, servis hesabıyla yazmayı, tablo silmeyi ve açmayı dener; üçü de reddedilmelidir (`veritabani/roller.sh`).
- [ ] Tablo değişikliği iki adımda: **önce ekle, sonra kullan, en son sil**
  - **Örnek:** `brand` sütununun adı `marka` olacak. 1. sürüm `marka`yı ekler ve ikisini de doldurur. 2. sürüm yalnız `marka`yı okur. 3. sürüm `brand`'i siler.
  - **Neden:** geçiş sırasında eski ve yeni sürüm aynı anda çalışır; geri alınca da eski sürüm yeni tabloyla çalışır.
  - **Atlanırsa:** sütun silinir, eski sürüm o saniye hata verir ve geri almak işe yaramaz.
  - **Denetim:** PR'da göç dosyası varsa bakılır: silme ya da ad değiştirme varsa, onu kullanan son sürüm yayından kalkmış olmalı.
- [ ] Yedek **geri yüklenerek** denendi: `./yedek.sh --dene`
  - **Neden:** hiç geri yüklenmemiş yedek bir umuttur.
  - **Atlanırsa:** yedeğin boş olduğu, ona ihtiyaç duyulan gün öğrenilir.
  - **Denetim:** komut yedeği geçici bir veritabanına açar ve satırları sayar. Ayda bir.
- [ ] Yedeğin bir kopyası başka bir yerde. **Henüz yok:** yedekler aynı sunucuda, sunucu giderse onlar da gider. Ürün verisi Open Food Facts'ten yeniden yüklenebildiği için bugün kabul edilebilir.

### 4 · Yayın akışı
- [ ] staging'de denenen imajın **aynısı** production'a geçti
  - **Neden:** aynı kod ertesi gün yeniden derlenince içine başka paket sürümleri girebilir; denenen şey o olmaz.
  - **Atlanırsa:** "staging'de çalışıyordu" cümlesi.
  - **Denetim:** production, digest'siz sürümü kabul etmez. Digest, imajın içeriğinden hesaplanan parmak izidir; tek bayt değişse o da değişir.
- [ ] "Yaşıyor" ile "hazır" ayrı
  - **Örnek:** dükkânın ışığı yanıyor (yaşıyor) ama kasiyer henüz gelmemiş (hazır değil). Müşteri ikincisine göre alınır.
  - `/healthz` yaşıyor mu, `/readyz` örnek bir etiketi okuyabiliyor mu. Hazır değilse trafik verilmez.
- [ ] Geri alma staging'de bir kez denendi: `./kur.sh --geri`

### 5 · Dış yüz
| | Neden | Atlanırsa | Nasıl denetlenir |
|---|---|---|---|
| HTTPS ve HSTS | Etiket ve sağlık durumu yolda okunmasın; tarayıcı bir daha `http` denemesin | Ortak Wi-Fi'daki biri okur | Prova `http` isteğinin yönlendirildiğine bakar |
| Güvenilen vekil sunucu | Servis herkesi Caddy'nin adresiyle görür | Ya herkes tek kotayı paylaşır ya da uydurma adresle sınırsız istek atılır | Prova altı uydurma adresle dener, altıncı istek 429 olmalı |
| Gövde sınırı | Dev istek belleği doldurur | Tek kişi servisi düşürür | 200 KB istek 413 almalı |
| CORS kapalı | Uygulamanın buna ihtiyacı yok | Başka bir site ziyaretçisinin tarayıcısından servisi kullanır | Yanıtta `access-control-…` başlığı olmamalı |
| `/docs` ve `/readyz` dışarıya kapalı | Gereksiz kapı | Saldırgana hazır harita | 404 almalı |
| Hata yanıtında ayrıntı yok | Hata metni etiketi ya da dosya yolunu taşıyabilir | Kişisel bilgi sızar | `tests/test_api.py` |

### 6 · Gözlem
- [ ] `./izle.sh` sayıları gösteriyor: istek, süre, hata türü
  - **Yazılmayan:** etiket metni, sağlık durumu, kişinin adresi. Bedeli: sorun çıkınca "kim, ne gönderdi" bilinemez, yalnız "kaç tane" bilinir.
  - **Denetim:** prova, isteğe gizli bir kelime koyar ve bütün günlüklerde arar.
- [ ] "Ayakta mı?" denetimi açıldı: GitHub'da `YAYIN_ADRESI` değişkeni yazılınca 15 dakikada bir sorar, sertifikanın süresine de bakar
  - **Alarm kime gider:** [zamanlama satırını son değiştiren kişiye](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs). Tek kişi olması zayıf nokta: [..] ikinci kişi kim?
  - **Sınırı:** GitHub yoğunken gecikebilir ve depo [60 gün hareketsiz kalırsa kendiliğinden kapanır](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows).
- [ ] Bütçe alarmı kuruldu. DigitalOcean [belirlediğin bütçenin yüzdelerinde e-posta atar](https://docs.digitalocean.com/platform/billing/); harcamayı durdurduğu yazmıyor.

## Komutlar
Docker kurulu bir Ubuntu sunucu, alan adından sunucuya bir **A kaydı** ve açık 80/443 kapıları gerekir. AAAA (IPv6) kaydı ekleme.

```bash
git clone https://github.com/leventtcaan/nutriscan.git && cd nutriscan/infra/yayin
```
```bash
cp .env.example .env && chmod 600 .env
```

| İş | Komut |
|---|---|
| İmaj üret | GitHub → Actions → **imaj** → Run workflow. Bu adım imajı GitHub'ın deposuna koyar; [ilk hâli gizlidir](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry), sunucu çekebilsin diye ya herkese açılır ya da sunucuya salt okunur anahtar verilir |
| staging'e kur | `./kur.sh <commit>` (sonunda production satırını yazar) |
| production'a geç | `./kur.sh <commit>@sha256:<digest>` |
| Geri al | `./kur.sh --geri` |
| Sayaçlar · yedek · yedek denemesi | `./izle.sh` · `./yedek.sh` · `./yedek.sh --dene` |

## Nerede? (fiyatlar 27 Aralık 2026'da resmî sayfalardan okundu, vergi hariç)
Servis yaklaşık 75 MB bellek kullanıyor (Mac'te ölçüldü). En küçük planlar yeter.

| Seçenek | Plan | Aylık | Artı | Eksi |
|---|---|---|---|---|
| **[DigitalOcean](https://www.digitalocean.com/pricing/droplets)** | 1 GB, 1 işlemci, 1000 GB trafik | **6 $** (512 MB: 4 $) | Sabit fiyat, IPv4 dahil, Frankfurt var, `kur.sh` olduğu gibi çalışır | İşletim sistemi güncellemesi bizde |
| [Hetzner](https://www.hetzner.com/cloud/regular-performance/) | CPX02: 1 GB, 1 işlemci, 20 TB trafik | 5,49 € (Helsinki), 6,49 € (Almanya) | En çok trafik, AB şirketi | O gün sayfada **"şu an alınamıyor"** yazıyordu |
| [Fly.io](https://fly.io/docs/about/pricing/) | 512 MB, paylaşımlı işlemci | 3,69 $ (bölgeye göre değişir; Frankfurt'ta 1 GB 7,73 $) | Sunucu bakımı yok | Fatura kullanıma göre; `kur.sh` ve Caddy yerine kendi ayarı yazılmalı |
| [Render](https://render.com/pricing) | 512 MB | 7 $ | En az iş | Ayarı yazılmalı. Ücretsiz planı [15 dakika sessizlikte uyuyor](https://render.com/docs/free), ilk istek yaklaşık 1 dakika bekler |

**Öneri: DigitalOcean 1 GB, Frankfurt, 6 $.** Fiyat sabit, bugün alınabiliyor, betiğimiz değişmeden çalışıyor ve taşınmak kolay (aynı
betik her Ubuntu'da çalışır). 512 MB planı denenmedi; geçiş anında iki sürüm birlikte çalışır. Hetzner yeniden satılırsa eşdeğeri.

Alan adı ücreti ayrıdır; bakılmadı.

**staging ayrı bir sunucudur**, yani sürekli açık kalırsa maliyet iki katı (12 $). Ucuz yolu: sürümden önce açmak, sonra silmek. Kapatmak
yetmez, [kapalı sunucu da ücretlidir, silmek gerekir](https://docs.digitalocean.com/products/droplets/details/pricing/).

## Kurmadan önce karar
1. **Kurallar.** Etkin kural yokken yayındaki servis her sonuca "Doğrulanamadı" der. İki kişilik inceleme bitmeden yayın anlamsız.
2. **Verinin ülkesi.** Etiket metni ve seçilen sağlık durumu yurt dışındaki sunucuya gider. Saklanmasa da bunun KVKK'da sağlık verisi ve
   yurt dışına aktarım sayılıp sayılmadığını bir hukukçu söylemeli. Türkiye'deki barındırıcılar bu yüzden ayrıca fiyatlanabilir.
3. **Telefondaki adres.** Sunucu adresi uygulamaya derlemede gömülür (`EXPO_PUBLIC_API_URL=https://…`); değişirse yeni sürüm gerekir.

## Bilinen sınırlar
- Tek sunucu: sunucunun kendisi giderse servis de gider. Hız sınırı bellektedir, her geçişte sıfırlanır.
- Göç adımı (`nutriscan.products migrate`) ürün verisi PR'ı birleşene kadar denenemedi; roller ve yedek ayrı bir tabloyla denendi.
- Prova GitHub'ın Linux makinesinde, kendi ürettiği sertifikayla yapılıyor. Gerçek sunucuda **denenmedi**.
- Barındırma şirketinin kendi ağ kayıtları bizim elimizde değildir.
