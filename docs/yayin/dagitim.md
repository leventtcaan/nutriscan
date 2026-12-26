# Servisi sunucuya kurmak

Hazır, ama **hiçbir yere kurulmadı**. Sunucu, alan adı ve ödeme kararı kişinindir.

```mermaid
flowchart LR
  T[Telefon] -- HTTPS --> C[Caddy<br/>sertifika, 443]
  C -- iç ağ --> A[Analiz servisi<br/>kök değil, dışarı kapalı]
  A --- D[(Kurallar ve sözlük<br/>imajın içinde, salt okunur)]
```

Veritabanı yok: servis bugün PostgreSQL ya da Qdrant kullanmıyor.

## Kurulum
Docker kurulu bir Ubuntu sunucu, alan adından sunucuya bir **A kaydı** ve açık 80/443 kapıları gerekir. AAAA (IPv6) kaydı ekleme:
Docker'ın varsayılan ağında bütün IPv6 kullanıcıları tek adres görünür ve aynı kotayı paylaşır.

```bash
git clone https://github.com/leventtcaan/nutriscan.git && cd nutriscan/infra/yayin
```
```bash
cp .env.example .env
```
`.env` içine alan adı yazılır, sonra tek komut:
```bash
./kur.sh
```

| İş | Komut |
|---|---|
| Yeni sürüm | `git pull && ./kur.sh` |
| Belirli sürüm | `./kur.sh <commit>` |
| Geri al | `./kur.sh --geri` (önceki imaj sunucuda durur, derleme yok) |
| Sayaçlar | `./izle.sh` |

Yeni sürüm açılmazsa betik eskisini kendisi geri getirir. Yalnız commit edilmiş dosyalar kurulur.

Depo gizliyse `git clone` için sunucuya **salt okunur** bir dağıtım anahtarı gerekir.

## Ne tutulur, ne tutulmaz
- **Tutulan:** durum koduna göre istek sayısı ve ortalama süre, beklenmeyen hatanın tür adı. Vekil yeniden başlayınca sıfırlanır.
- **Tutulmayan:** etiket metni, sağlık durumu, kişinin adresi, istek yolu. Caddy'nin erişim kaydı hiç açılmadı, hata kaydı da kapatıldı,
  çünkü hata satırı adresi ve yolu içerir. Bedeli: sorun çıkınca "kim, ne gönderdi" bilinemez, yalnız "kaç tane" bilinir.
- Adres, hız sınırı için en çok birkaç dakika bellekte durur; diske yazılmaz.
- Barındırma şirketinin kendi ağ kayıtları bizim elimizde değildir.

"Servis çöktü" uyarısı yok; dışarıdan `/healthz` yoklayan bir hizmet seçilirse eklenir.

## Nerede? (fiyatlar 27 Aralık 2026'da resmî sayfalardan okundu, vergi hariç)
Servis yaklaşık 75 MB bellek kullanıyor (Mac'te ölçüldü). En küçük planlar yeter.

| Seçenek | Plan | Aylık | Artı | Eksi |
|---|---|---|---|---|
| **[DigitalOcean](https://www.digitalocean.com/pricing/droplets)** | 1 GB, 1 işlemci, 1000 GB trafik | **6 $** (512 MB: 4 $) | Sabit fiyat, IPv4 dahil, Frankfurt var, `kur.sh` olduğu gibi çalışır | İşletim sistemi güncellemesi bizde |
| [Hetzner](https://www.hetzner.com/cloud/regular-performance/) | CPX02: 1 GB, 1 işlemci, 20 TB trafik | 5,49 € (Helsinki), 6,49 € (Almanya) | En çok trafik, AB şirketi | O gün sayfada **"şu an alınamıyor"** yazıyordu |
| [Fly.io](https://fly.io/docs/about/pricing/) | 512 MB, paylaşımlı işlemci | 3,69 $ (bölgeye göre değişir; Frankfurt'ta 1 GB 7,73 $) | Sunucu bakımı yok | Fatura kullanıma göre; `kur.sh` ve Caddy yerine kendi ayarı yazılmalı |
| [Render](https://render.com/pricing) | 512 MB | 7 $ | En az iş | Ayarı yazılmalı. Ücretsiz planı [15 dakika sessizlikte uyuyor](https://render.com/docs/free), ilk istek yaklaşık 1 dakika bekler |

**Öneri: DigitalOcean 1 GB, Frankfurt, 6 $.** Fiyat sabit, bugün alınabiliyor, betiğimiz değişmeden çalışıyor ve taşınmak kolay (aynı
betik her Ubuntu'da çalışır). 512 MB planı servis için yeter, ama imaj sunucuda derlendiği için denenmedi. Hetzner yeniden satılırsa eşdeğeri.

Alan adı ücreti ayrıdır; bakılmadı.

## Kurmadan önce karar
1. **Kurallar.** Etkin kural yokken yayındaki servis her sonuca "Doğrulanamadı" der. İki kişilik inceleme bitmeden yayın anlamsız.
2. **Verinin ülkesi.** Etiket metni ve seçilen sağlık durumu yurt dışındaki sunucuya gider. Saklanmasa da bunun KVKK'da sağlık verisi ve
   yurt dışına aktarım sayılıp sayılmadığını bir hukukçu söylemeli. Türkiye'deki barındırıcılar bu yüzden ayrıca fiyatlanabilir.
3. **Telefondaki adres.** Sunucu adresi uygulamaya derlemede gömülür (`EXPO_PUBLIC_API_URL=https://…`); değişirse yeni sürüm gerekir.

## Bilinen sınırlar
- Tek sunucu, tek işlem. Hız sınırı bellekte; servis yeniden başlayınca sıfırlanır.
- Python paketleri imaj derlenirken en yeni uygun sürümle gelir. Geri alma hazır imajı kullandığı için bundan etkilenmez.
- Kurulum her PR'da GitHub'ın Linux makinesinde denenir (`.github/workflows/yayin.yml`): kurma, HTTPS, kota, sayaç, bozuk sürümden dönüş.
  Gerçek bir sunucuda ve gerçek sertifikayla **denenmedi**.
