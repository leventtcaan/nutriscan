import type { KnownProduct } from '../../api/types';
import { t } from '../../i18n';
import { fromWeb } from '../products/findList';
import { byLanguageModel } from '../products/readUnknown';
import { isWater } from '../products/water';

const siteOf = (url: string | null) => /^https?:\/\/(?:www\.)?([^/:?#]+)/u.exec(url ?? '')?.[1] ?? t('source.web');

/** Where the list of a product comes from, in a few words. */
export function sourceName(record: KnownProduct): string {
  if (fromWeb(record)) return siteOf(record.label.url);
  if (byLanguageModel(record)) return t('source.photo');
  if (record.label.source === 'sok-market') return t('source.store');
  if (record.label.source === 'tgk-etiketleme-2017') return t('source.law');
  return t('source.off');
}

/** What to know about that source, for someone who opens it. The one place that says a language model was at work. */
export function sourceNote(record: KnownProduct): string {
  const date = new Date(record.label.seen_on).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  if (isWater(record)) return t('record.waterNote');
  if (fromWeb(record)) return t('record.webNote');
  if (byLanguageModel(record)) return t('record.aiNote', { date });
  const note = t(record.from_photo ? 'record.photoNote' : 'record.note', { date });
  return record.label.source === 'sok-market' ? note : `${note} ${t(record.photo ? 'record.licencePhoto' : 'record.licence')}`;
}
