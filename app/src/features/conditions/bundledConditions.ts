import { t } from '../../i18n';

// Keep these ids and their names in sync with data/kurallar/durumlar.csv.
const ids = [
  'colyak',
  'diyabet',
  'kronik_bobrek',
  'fenilketonuri',
  'sulfit_hassasiyeti',
  'laktoz_intoleransi',
  'hipertansiyon',
  'yumurta_alerjisi',
  'yer_fistigi_alerjisi',
  'soya_alerjisi',
  'sut_alerjisi',
  'sert_kabuklu_alerjisi',
  'balik_alerjisi',
  'kabuklu_alerjisi',
  'yumusakca_alerjisi',
  'susam_alerjisi',
  'hardal_alerjisi',
  'kereviz_alerjisi',
  'aci_bakla_alerjisi',
] as const;

export const bundledConditions = ids.map((condition_id) => ({
  condition_id,
  name_tr: t(`condition.name.${condition_id}`),
}));
