/**
 * What the rules and the product records rest on. `sources.test.ts` compares this with the rule table and the source
 * register in `data/`, so a rule cannot cite a document that is missing here.
 */
export const SOURCES: Record<'rules' | 'products', readonly (readonly [id: string, url: string])[]> = {
  rules: [
    ['tgk-etiketleme-2017', 'https://www.resmigazete.gov.tr/eskiler/2017/01/20170126M1-6-1.pdf'],
    ['tgk-kilavuz', 'https://kms.kaysis.gov.tr/Home/Goster/204259'],
    ['eu-1169-2011', 'https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng'],
    ['eu-1924-2006', 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02006R1924-20141213'],
    ['codex-cxs-118-1979', 'https://www.ruokavirasto.fi/globalassets/yritykset/elintarvikeala/valmistus/elintarvikeryhmat/erityisille-ryhmille-tarkoitetut-elintarvikkeet/vanhat-erityisruokavaliovalmisteet/gluteenittomat-ja-erittain-vahagluteeniset-elintarvikkeet/codex_cxs_118e.pdf'],
    ['niddk-celiac-treatment', 'https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease/treatment'],
    ['efsa-laktoz-2010', 'https://doi.org/10.2903/j.efsa.2010.1777'],
    ['efsa-sulphite-2014', 'https://doi.org/10.2903/j.efsa.2014.3894'],
    ['ada-2026', 'https://doi.org/10.2337/dc26-S005'],
    ['who-sodyum-2012', 'https://www.who.int/publications/i/item/9789241504836'],
    ['kdigo-2024', 'https://kdigo.org/wp-content/uploads/2024/03/KDIGO-2024-CKD-Guideline.pdf'],
    ['kdigo-ckd-mbd-2017', 'https://kdigo.org/wp-content/uploads/2017/02/KDIGO_CKD_MBD_Guideline_r6.pdf'],
    ['acmg-pku-2023', 'https://doi.org/10.1016/j.gim.2024.101289'],
  ],
  products: [['off-turkiye', 'https://world.openfoodfacts.org'], ['sok-market', 'https://www.sokmarket.com.tr'],
    ['web-arama', 'https://api-docs.deepseek.com/guides/search/']],
};
