import { t } from '../../i18n';

/** Texts of the scan screens. They follow the same rules as i18n/tr.json (no claims about health). */
export const strings = {
  askTitle: 'İçindekiler listesini kameraya göster.',
  askBody: 'Yazı telefonunda okunur. Fotoğraf hiçbir yere gitmez.',
  askAllow: 'Kamerayı aç',
  writeInstead: 'Elle yazacağım',
  shelfPhoto: 'Markette elde tutulan bir paket',

  deniedTitle: 'Kamera kapalı',
  deniedBody: 'Telefon ayarlarından açabilirsin.',
  deniedSettings: 'Ayarları aç',

  aim: 'İçindekiler listesini göster',
  aimTable: 'Besin değerleri tablosunu göster',
  noCamera: 'Kamera açılamadı. Fotoğraflardan seçebilirsin.',
  reading: 'Okuyorum',
  cancel: 'Vazgeç',
  close: 'Kamerayı kapat',
  light: 'Işık',
  capture: 'Fotoğraf çek',
  gallery: t('scan.gallery'),
  write: 'Elle yaz',
  sample: 'Örnek etiket',
  kept: (count: number) => `${count} ürüne baktın`,
  keptLabel: (count: number) => `${count} ürüne baktın. Hepsini gör`,

  packKnown: (name: string) => `${name}. Şimdi içindekiler listesini göster`,
  packNew: 'Barkod okundu. Şimdi içindekiler listesini göster',
  packSeen: 'Buna bakmıştın',
  packRecord: 'Kayıtlı içindekilere bak',
  packUnnamed: 'Bu ürün',
  whichTitle: (count: number) => (count > 1 ? 'Hangisi?' : 'Bu mu?'),
  whichBody: 'Paketin önünden buldum.',
  none: 'Hiçbiri',

  again: 'Tekrar çek',
  blurryTitle: 'Biraz bulanık çıktı',
  blurryBody: 'Paketi düzleştirip tekrar tut.',
  otherSideTitle: 'İçindekiler burada görünmüyor',
  otherSideBody: 'Paketin diğer yüzünü çevir.',
  noValueTitle: 'Bu sayıyı tabloda bulamadım',
  noValueBody: 'Tabloyu düz tutup tekrar çek ya da sayıyı kendin yaz.',
  failedTitle: 'Fotoğraf okunamadı',
  failedBody: 'Tekrar çekebilir ya da listeyi elle yazabilirsin.',
  unavailableTitle: 'Bu telefonda yazı okunamıyor',
  unavailableBody: 'İçindekiler listesini elle yazabilirsin.',
} as const;
