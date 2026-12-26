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
  noCamera: 'Kamera açılamadı. Fotoğraflardan seçebilirsin.',
  reading: 'Okuyorum',
  cancel: 'Vazgeç',
  close: 'Kamerayı kapat',
  light: 'Işık',
  capture: 'Fotoğraf çek',
  gallery: 'Fotoğraflardan seç',
  write: 'Elle yaz',
  sample: 'Örnek etiket',

  again: 'Tekrar çek',
  blurryTitle: 'Biraz bulanık çıktı',
  blurryBody: 'Paketi düzleştirip tekrar tut.',
  otherSideTitle: 'İçindekiler burada görünmüyor',
  otherSideBody: 'Paketin diğer yüzünü çevir.',
  failedTitle: 'Fotoğrafı okuyamadım',
  failedBody: 'Tekrar çekebilir ya da listeyi elle yazabilirsin.',
  unavailableTitle: 'Bu telefonda yazı okunamıyor',
  unavailableBody: 'İçindekiler listesini elle yazabilirsin.',
} as const;
