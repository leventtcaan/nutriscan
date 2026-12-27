/**
 * The card for someone who does not speak Turkish. A wrong word here can make someone ill, so:
 * - names of foods follow Annex II of Regulation (EU) No 1169/2011 in that language (data/kaynaklar.csv, `eu-1169-2011`),
 *   with everyday examples behind them; a language without an official list is not offered;
 * - foods stand alone after "Must not eat:", so nothing has to be inflected;
 * - `reviewed` turns true only after someone who speaks the language has read all of it.
 */
export const FOODS = [
  'colyak', 'laktoz_intoleransi', 'sut_alerjisi', 'yumurta_alerjisi', 'yer_fistigi_alerjisi', 'sert_kabuklu_alerjisi', 'soya_alerjisi',
  'balik_alerjisi', 'kabuklu_alerjisi', 'yumusakca_alerjisi', 'susam_alerjisi', 'hardal_alerjisi', 'kereviz_alerjisi', 'aci_bakla_alerjisi',
] as const;
export type Food = typeof FOODS[number];

export const ANSWERS = ['yes', 'no', 'unsure'] as const;
export type Answer = typeof ANSWERS[number];

export interface CardLanguage {
  code: string;
  /** As its speakers write it. */
  name: string;
  nameTr: string;
  reviewed: boolean;
  coeliac: string;
  lactose: string;
  allergy: string;
  mustNot: string;
  medical: string;
  ask: string;
  inside: string;
  touch: string;
  answers: Record<Answer, string>;
  foods: Record<Food, string>;
  /** Needs that are about an amount, which a kitchen cannot answer with yes or no. Not in every language. */
  sentences?: Record<string, readonly [string, string]>;
}

export const CARD_LANGUAGES: readonly CardLanguage[] = [
  {
    code: 'en', name: 'English', nameTr: 'İngilizce', reviewed: false,
    coeliac: 'Coeliac disease', lactose: 'Lactose intolerance', allergy: 'Food allergy',
    mustNot: 'Must not eat:', medical: 'This is a medical need, not a choice.', ask: 'Please ask the kitchen and tap an answer:',
    inside: 'Is any of this in the dish, the sauce or the ready-made ingredients?',
    touch: 'Could the dish touch any of this, for example in the same oil, in the same pan or on the same board?',
    answers: { yes: 'Yes', no: 'No', unsure: 'Not sure' },
    foods: {
      colyak: 'Gluten: wheat, rye, barley, oats (flour, bread, pasta, breadcrumbs, soy sauce)', laktoz_intoleransi: 'Lactose (milk, cream)',
      sut_alerjisi: 'Milk (cheese, butter, cream, yoghurt)', yumurta_alerjisi: 'Eggs (mayonnaise)', yer_fistigi_alerjisi: 'Peanuts',
      sert_kabuklu_alerjisi: 'Nuts: almonds, hazelnuts, walnuts, cashews, pistachios', soya_alerjisi: 'Soybeans (tofu, soy sauce)', balik_alerjisi: 'Fish',
      kabuklu_alerjisi: 'Crustaceans (prawns, crab, lobster)', yumusakca_alerjisi: 'Molluscs (mussels, squid, octopus)',
      susam_alerjisi: 'Sesame seeds (tahini)', hardal_alerjisi: 'Mustard', kereviz_alerjisi: 'Celery', aci_bakla_alerjisi: 'Lupin',
    },
    sentences: {
      diyabet: ['I watch my sugar.', 'Syrup, honey and molasses count too.'],
      hipertansiyon: ['I watch my salt.', 'Could it be low in salt or unsalted?'],
      kronik_bobrek: ['I have kidney disease.', 'Could you tell me what salt and additives are in it?'],
      sulfit_hassasiyeti: ['I avoid sulphites.', 'Careful with dried fruit and vinegar.'],
      fenilketonuri: ['I must limit phenylalanine.', 'Careful with meat, fish, eggs, dairy, pulses and aspartame.'],
    },
  },
  {
    code: 'de', name: 'Deutsch', nameTr: 'Almanca', reviewed: false,
    coeliac: 'Zöliakie', lactose: 'Laktoseintoleranz', allergy: 'Lebensmittelallergie',
    mustNot: 'Darf nicht essen:', medical: 'Das ist medizinisch notwendig, keine Vorliebe.', ask: 'Bitte fragen Sie in der Küche nach und tippen Sie auf eine Antwort:',
    inside: 'Ist etwas davon im Gericht, in der Soße oder in den Fertigzutaten?',
    touch: 'Kann das Gericht damit in Berührung kommen, zum Beispiel im selben Öl, in derselben Pfanne oder auf demselben Brett?',
    answers: { yes: 'Ja', no: 'Nein', unsure: 'Weiß nicht' },
    foods: {
      colyak: 'Gluten: Weizen, Roggen, Gerste, Hafer (Mehl, Brot, Nudeln, Paniermehl, Sojasoße)', laktoz_intoleransi: 'Laktose (Milch, Sahne)',
      sut_alerjisi: 'Milch (Käse, Butter, Sahne, Joghurt)', yumurta_alerjisi: 'Eier (Mayonnaise)', yer_fistigi_alerjisi: 'Erdnüsse',
      sert_kabuklu_alerjisi: 'Schalenfrüchte: Mandeln, Haselnüsse, Walnüsse, Cashewnüsse, Pistazien', soya_alerjisi: 'Sojabohnen (Tofu, Sojasoße)', balik_alerjisi: 'Fisch',
      kabuklu_alerjisi: 'Krebstiere (Garnelen, Krabben, Hummer)', yumusakca_alerjisi: 'Weichtiere (Muscheln, Tintenfisch, Oktopus)',
      susam_alerjisi: 'Sesamsamen (Tahini)', hardal_alerjisi: 'Senf', kereviz_alerjisi: 'Sellerie', aci_bakla_alerjisi: 'Lupinen',
    },
  },
  {
    code: 'el', name: 'Ελληνικά', nameTr: 'Yunanca', reviewed: false,
    coeliac: 'Κοιλιοκάκη', lactose: 'Δυσανεξία στη λακτόζη', allergy: 'Τροφική αλλεργία',
    mustNot: 'Δεν πρέπει να φάει:', medical: 'Είναι ιατρική ανάγκη, όχι προτίμηση.', ask: 'Παρακαλώ ρωτήστε την κουζίνα και πατήστε μια απάντηση:',
    inside: 'Υπάρχει κάτι από αυτά στο πιάτο, στη σάλτσα ή στα έτοιμα υλικά;',
    touch: 'Μπορεί το φαγητό να έρθει σε επαφή με κάτι από αυτά, για παράδειγμα στο ίδιο λάδι, στο ίδιο τηγάνι ή στην ίδια επιφάνεια κοπής;',
    answers: { yes: 'Ναι', no: 'Όχι', unsure: 'Δεν ξέρω' },
    foods: {
      colyak: 'Γλουτένη: σιτάρι, σίκαλη, κριθάρι, βρώμη (αλεύρι, ψωμί, ζυμαρικά, φρυγανιά τριμμένη, σάλτσα σόγιας)', laktoz_intoleransi: 'Λακτόζη (γάλα, κρέμα γάλακτος)',
      sut_alerjisi: 'Γάλα (τυρί, βούτυρο, κρέμα γάλακτος, γιαούρτι)', yumurta_alerjisi: 'Αυγά (μαγιονέζα)', yer_fistigi_alerjisi: 'Αραχίδες (αράπικα φιστίκια)',
      // "φιστίκια" alone can mean peanuts, so the pistachio carries its full name.
      sert_kabuklu_alerjisi: 'Καρποί με κέλυφος: αμύγδαλα, φουντούκια, καρύδια, κάσιους, φιστίκια Αιγίνης', soya_alerjisi: 'Σόγια (τόφου, σάλτσα σόγιας)', balik_alerjisi: 'Ψάρια',
      kabuklu_alerjisi: 'Καρκινοειδή (γαρίδες, καβούρια, αστακός)', yumusakca_alerjisi: 'Μαλάκια (μύδια, καλαμάρια, χταπόδι)',
      susam_alerjisi: 'Σπόροι σησαμιού (ταχίνι)', hardal_alerjisi: 'Σινάπι (μουστάρδα)', kereviz_alerjisi: 'Σέλινο', aci_bakla_alerjisi: 'Λούπινο',
    },
  },
  {
    code: 'bg', name: 'Български', nameTr: 'Bulgarca', reviewed: false,
    coeliac: 'Цьолиакия', lactose: 'Непоносимост към лактоза', allergy: 'Хранителна алергия',
    mustNot: 'Не трябва да яде:', medical: 'Това е медицинска необходимост, а не предпочитание.', ask: 'Моля, попитайте в кухнята и докоснете отговор:',
    inside: 'Има ли нещо от това в ястието, в соса или в готовите съставки?',
    touch: 'Възможно ли е ястието да влезе в контакт с нещо от това, например в същото олио, в същия тиган или на същата дъска?',
    answers: { yes: 'Да', no: 'Не', unsure: 'Не знам' },
    foods: {
      colyak: 'Глутен: пшеница, ръж, ечемик, овес (брашно, хляб, паста, галета, соев сос)', laktoz_intoleransi: 'Лактоза (мляко, сметана)',
      sut_alerjisi: 'Мляко (сирене, масло, сметана, кисело мляко)', yumurta_alerjisi: 'Яйца (майонеза)', yer_fistigi_alerjisi: 'Фъстъци',
      sert_kabuklu_alerjisi: 'Ядки: бадеми, лешници, орехи, кашу, шамфъстък', soya_alerjisi: 'Соя (тофу, соев сос)', balik_alerjisi: 'Риба',
      kabuklu_alerjisi: 'Ракообразни (скариди, раци, омар)', yumusakca_alerjisi: 'Мекотели (миди, калмари, октопод)',
      susam_alerjisi: 'Сусамово семе (тахан)', hardal_alerjisi: 'Синап (горчица)', kereviz_alerjisi: 'Целина', aci_bakla_alerjisi: 'Лупина',
    },
  },
  {
    code: 'it', name: 'Italiano', nameTr: 'İtalyanca', reviewed: false,
    coeliac: 'Celiachia', lactose: 'Intolleranza al lattosio', allergy: 'Allergia alimentare',
    mustNot: 'Non può mangiare:', medical: 'È una necessità medica, non una preferenza.', ask: 'Per favore, chieda in cucina e tocchi una risposta:',
    inside: 'C’è qualcosa di questo nel piatto, nella salsa o negli ingredienti già pronti?',
    touch: 'Il piatto può entrare in contatto con qualcosa di questo, per esempio nello stesso olio, nella stessa padella o sullo stesso tagliere?',
    answers: { yes: 'Sì', no: 'No', unsure: 'Non lo so' },
    foods: {
      colyak: 'Glutine: grano, segale, orzo, avena (farina, pane, pasta, pangrattato, salsa di soia)', laktoz_intoleransi: 'Lattosio (latte, panna)',
      sut_alerjisi: 'Latte (formaggio, burro, panna, yogurt)', yumurta_alerjisi: 'Uova (maionese)', yer_fistigi_alerjisi: 'Arachidi',
      sert_kabuklu_alerjisi: 'Frutta a guscio: mandorle, nocciole, noci, anacardi, pistacchi', soya_alerjisi: 'Soia (tofu, salsa di soia)', balik_alerjisi: 'Pesce',
      kabuklu_alerjisi: 'Crostacei (gamberi, granchio, astice)', yumusakca_alerjisi: 'Molluschi (cozze, calamari, polpo)',
      susam_alerjisi: 'Semi di sesamo (tahina)', hardal_alerjisi: 'Senape', kereviz_alerjisi: 'Sedano', aci_bakla_alerjisi: 'Lupini',
    },
  },
  {
    code: 'es', name: 'Español', nameTr: 'İspanyolca', reviewed: false,
    coeliac: 'Enfermedad celíaca', lactose: 'Intolerancia a la lactosa', allergy: 'Alergia alimentaria',
    mustNot: 'No puede comer:', medical: 'Es una necesidad médica, no una preferencia.', ask: 'Por favor, pregunte en la cocina y toque una respuesta:',
    inside: '¿Hay algo de esto en el plato, en la salsa o en los ingredientes ya preparados?',
    touch: '¿Puede el plato entrar en contacto con algo de esto, por ejemplo en el mismo aceite, en la misma sartén o en la misma tabla?',
    answers: { yes: 'Sí', no: 'No', unsure: 'No lo sé' },
    foods: {
      colyak: 'Gluten: trigo, centeno, cebada, avena (harina, pan, pasta, pan rallado, salsa de soja)', laktoz_intoleransi: 'Lactosa (leche, nata)',
      sut_alerjisi: 'Leche (queso, mantequilla, nata, yogur)', yumurta_alerjisi: 'Huevos (mayonesa)', yer_fistigi_alerjisi: 'Cacahuetes',
      sert_kabuklu_alerjisi: 'Frutos de cáscara: almendras, avellanas, nueces, anacardos, pistachos', soya_alerjisi: 'Soja (tofu, salsa de soja)', balik_alerjisi: 'Pescado',
      kabuklu_alerjisi: 'Crustáceos (gambas, cangrejo, bogavante)', yumusakca_alerjisi: 'Moluscos (mejillones, calamares, pulpo)',
      susam_alerjisi: 'Granos de sésamo (tahini)', hardal_alerjisi: 'Mostaza', kereviz_alerjisi: 'Apio', aci_bakla_alerjisi: 'Altramuces',
    },
  },
  {
    code: 'fr', name: 'Français', nameTr: 'Fransızca', reviewed: false,
    coeliac: 'Maladie cœliaque', lactose: 'Intolérance au lactose', allergy: 'Allergie alimentaire',
    mustNot: 'Ne doit pas manger :', medical: 'C’est une nécessité médicale, pas une préférence.', ask: 'Merci de demander en cuisine et de toucher une réponse :',
    inside: 'Y a-t-il un de ces ingrédients dans le plat, la sauce ou les produits déjà préparés ?',
    touch: 'Le plat peut-il entrer en contact avec l’un d’eux, par exemple dans la même huile, dans la même poêle ou sur la même planche ?',
    answers: { yes: 'Oui', no: 'Non', unsure: 'Je ne sais pas' },
    foods: {
      colyak: 'Gluten : blé, seigle, orge, avoine (farine, pain, pâtes, chapelure, sauce soja)', laktoz_intoleransi: 'Lactose (lait, crème)',
      sut_alerjisi: 'Lait (fromage, beurre, crème, yaourt)', yumurta_alerjisi: 'Œufs (mayonnaise)', yer_fistigi_alerjisi: 'Arachides (cacahuètes)',
      sert_kabuklu_alerjisi: 'Fruits à coque : amandes, noisettes, noix, noix de cajou, pistaches', soya_alerjisi: 'Soja (tofu, sauce soja)', balik_alerjisi: 'Poissons',
      kabuklu_alerjisi: 'Crustacés (crevettes, crabe, homard)', yumusakca_alerjisi: 'Mollusques (moules, calamars, poulpe)',
      susam_alerjisi: 'Graines de sésame (tahini)', hardal_alerjisi: 'Moutarde', kereviz_alerjisi: 'Céleri', aci_bakla_alerjisi: 'Lupin',
    },
  },
];

export const isFood = (id: string): id is Food => (FOODS as readonly string[]).includes(id);

/** What the person has, each once: "Coeliac disease · Food allergy". */
export function cardTitle(language: CardLanguage, foods: readonly Food[]): string {
  return [...new Set(foods.map((id) => (
    id === 'colyak' ? language.coeliac : id === 'laktoz_intoleransi' ? language.lactose : language.allergy
  )))].join(' · ');
}
