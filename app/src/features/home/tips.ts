/** Short facts for people who read labels. Each was checked against the page it links to; none is advice for one person. */
const REGULATION = 'https://www.resmigazete.gov.tr/eskiler/2017/01/20170126M1-6.htm';
const ANNEXES = 'https://www.resmigazete.gov.tr/eskiler/2017/01/20170126M1-6-1.pdf';

export const TIPS = [
  { key: 'order', drawing: 'label', url: REGULATION },
  { key: 'allergens', drawing: 'label', url: REGULATION },
  { key: 'gluten', drawing: 'colyak', url: ANNEXES },
  { key: 'salt', drawing: 'hipertansiyon', url: 'https://www.who.int/news-room/fact-sheets/detail/sodium-reduction' },
  { key: 'sodium', drawing: 'hipertansiyon', url: REGULATION },
] as const;

/** One a day, the same all day. */
export const tipOfDay = (now = Date.now()) => Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / 86_400_000) % TIPS.length;
