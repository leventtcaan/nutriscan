/**
 * The card for someone who does not speak Turkish. A wrong word here can make someone ill, so:
 * - names of foods follow Annex II of Regulation (EU) No 1169/2011 in that language (data/kaynaklar.csv, `eu-1169-2011`),
 *   with everyday examples behind them; a language without an official list is not offered;
 * - a list is complete or says "everything made from them": a cook reads what is not on it as allowed;
 * - foods stand alone after "Must not eat:", so nothing has to be inflected;
 * - `reviewed` turns true only after someone who speaks the language has read all of it.
 */
export const FOODS = [
  'colyak', 'sut_alerjisi', 'yumurta_alerjisi', 'yer_fistigi_alerjisi', 'sert_kabuklu_alerjisi', 'soya_alerjisi',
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
  allergy: string;
  mustNot: string;
  medical: string;
  ask: string;
  inside: string;
  touch: string;
  /** A guess must land on "not sure". */
  check: string;
  answers: Record<Answer, string>;
  foods: Record<Food, string>;
  /** Needs where the amount matters: asked for in words, never as "must not eat". Most languages have only some of them. */
  sentences: Record<string, readonly [string, string]>;
}

export const CARD_LANGUAGES: readonly CardLanguage[] = [
  {
    code: 'en', name: 'English', nameTr: 'İngilizce', reviewed: false,
    coeliac: 'Coeliac disease', allergy: 'Food allergy',
    mustNot: 'Must not eat:', medical: 'This is a medical need, not a choice.', ask: 'Please ask the kitchen and choose an answer:',
    inside: 'Does the dish, the sauce or any ready-made ingredient contain anything on this list?',
    touch: 'While it is prepared or served, could anything on this list get into the dish, for example from used frying oil, a pan, a cutting board or a spoon?',
    check: 'If you cannot check this, please choose “Not sure”.',
    answers: { yes: 'Yes', no: 'No', unsure: 'Not sure' },
    foods: {
      colyak: 'Cereals containing gluten: wheat, spelt, rye, barley, oats, and everything made from them (flour, bread, pasta, breadcrumbs, malt, soy sauce with wheat)',
      sut_alerjisi: 'Milk and everything made from it (cheese, butter, cream, yoghurt, whey), also lactose-free milk', yumurta_alerjisi: 'Eggs and everything made from them (mayonnaise with egg)', yer_fistigi_alerjisi: 'Peanuts',
      sert_kabuklu_alerjisi: 'Tree nuts: almonds, hazelnuts, walnuts, cashews, pecans, Brazil nuts, pistachios, macadamia nuts', soya_alerjisi: 'Soybeans (tofu, soy sauce)', balik_alerjisi: 'Fish',
      kabuklu_alerjisi: 'Crustaceans (prawns, crab, lobster)', yumusakca_alerjisi: 'Molluscs (mussels, squid, octopus)',
      susam_alerjisi: 'Sesame seeds (tahini)', hardal_alerjisi: 'Mustard', kereviz_alerjisi: 'Celery, celeriac and celery salt', aci_bakla_alerjisi: 'Lupin (lupin flour)',
    },
    sentences: {
      laktoz_intoleransi: ['I have lactose intolerance.', 'Is there a lactose-free option? Milk, cream, yoghurt, whey and milk powder count too.'],
      diyabet: ['I need to limit sugar.', 'Syrup, honey and grape molasses count too.'],
      hipertansiyon: ['I need to limit salt.', 'Could it be low in salt or unsalted?'],
      kronik_bobrek: ['I have kidney disease.', 'How much salt was added, and which additives were used?'],
      sulfit_hassasiyeti: ['I must avoid sulphites.', 'Please check the dish, also wine, dried fruit and vinegar in it.'],
      fenilketonuri: ['I must limit phenylalanine.', 'Please tell me if the dish contains meat, fish, eggs, dairy, pulses or aspartame.'],
    },
  },
  {
    code: 'de', name: 'Deutsch', nameTr: 'Almanca', reviewed: false,
    coeliac: 'Zöliakie', allergy: 'Lebensmittelallergie',
    mustNot: 'Darf nicht essen:', medical: 'Das ist medizinisch notwendig, keine Vorliebe.', ask: 'Bitte fragen Sie in der Küche nach und wählen Sie eine Antwort:',
    inside: 'Enthält das Gericht, die Soße oder eine fertig gekaufte Zutat etwas von dieser Liste?',
    touch: 'Kann beim Zubereiten oder Servieren etwas von dieser Liste in das Gericht gelangen, zum Beispiel durch gebrauchtes Frittieröl, eine Pfanne, ein Schneidebrett oder einen Löffel?',
    check: 'Wenn Sie es nicht prüfen können, wählen Sie bitte „Weiß nicht“.',
    answers: { yes: 'Ja', no: 'Nein', unsure: 'Weiß nicht' },
    foods: {
      colyak: 'Glutenhaltiges Getreide: Weizen, Dinkel, Roggen, Gerste, Hafer und alles daraus (Mehl, Brot, Nudeln, Paniermehl, Malz, Sojasoße mit Weizen)',
      sut_alerjisi: 'Milch und alles daraus (Käse, Butter, Sahne, Joghurt, Molke), auch laktosefreie Milch', yumurta_alerjisi: 'Eier und alles daraus (Mayonnaise mit Ei)', yer_fistigi_alerjisi: 'Erdnüsse',
      sert_kabuklu_alerjisi: 'Schalenfrüchte: Mandeln, Haselnüsse, Walnüsse, Kaschunüsse (Cashews), Pecannüsse, Paranüsse, Pistazien, Macadamianüsse', soya_alerjisi: 'Sojabohnen (Tofu, Sojasoße)', balik_alerjisi: 'Fisch',
      kabuklu_alerjisi: 'Krebstiere (Garnelen, Taschenkrebs, Hummer)', yumusakca_alerjisi: 'Weichtiere (Muscheln, Tintenfisch, Oktopus)',
      susam_alerjisi: 'Sesamsamen (Tahini)', hardal_alerjisi: 'Senf', kereviz_alerjisi: 'Sellerie (Stange, Knolle, Selleriesalz)', aci_bakla_alerjisi: 'Lupinen (Lupinenmehl)',
    },
    sentences: {
      laktoz_intoleransi: ['Ich habe eine Laktoseintoleranz.', 'Gibt es eine laktosefreie Variante? Milch, Sahne, Joghurt, Molke und Milchpulver zählen auch dazu.'],
    },
  },
  {
    code: 'el', name: 'Ελληνικά', nameTr: 'Yunanca', reviewed: false,
    coeliac: 'Κοιλιοκάκη', allergy: 'Τροφική αλλεργία',
    mustNot: 'Δεν πρέπει να φάει:', medical: 'Είναι ιατρική ανάγκη, όχι προτίμηση.', ask: 'Παρακαλώ ρωτήστε την κουζίνα και επιλέξτε μια απάντηση:',
    inside: 'Περιέχει το πιάτο, η σάλτσα ή κάποιο έτοιμο υλικό κάτι από αυτόν τον κατάλογο;',
    touch: 'Κατά την προετοιμασία ή το σερβίρισμα, μπορεί να περάσει στο πιάτο κάτι από αυτόν τον κατάλογο, για παράδειγμα από χρησιμοποιημένο λάδι τηγανίσματος, τηγάνι, επιφάνεια κοπής ή κουτάλι;',
    check: 'Αν δεν μπορείτε να το ελέγξετε, επιλέξτε «Δεν ξέρω».',
    answers: { yes: 'Ναι', no: 'Όχι', unsure: 'Δεν ξέρω' },
    foods: {
      colyak: 'Δημητριακά που περιέχουν γλουτένη: σιτάρι, όλυρα, σίκαλη, κριθάρι, βρώμη και ό,τι φτιάχνεται από αυτά (αλεύρι, ψωμί, ζυμαρικά, τριμμένη φρυγανιά, βύνη, σάλτσα σόγιας με σιτάρι)',
      sut_alerjisi: 'Γάλα και ό,τι φτιάχνεται από αυτό (τυρί, βούτυρο, κρέμα γάλακτος, γιαούρτι, ορός γάλακτος), ακόμη και γάλα χωρίς λακτόζη', yumurta_alerjisi: 'Αυγά και ό,τι φτιάχνεται από αυτά (μαγιονέζα με αυγό)', yer_fistigi_alerjisi: 'Αραχίδες (αράπικα φιστίκια)',
      // "φιστίκια" alone can mean peanuts, so the pistachio carries its botanical name too.
      sert_kabuklu_alerjisi: 'Καρποί με κέλυφος: αμύγδαλα, φουντούκια, καρύδια, κάσιους, πεκάν, καρύδια Βραζιλίας, κελυφωτά φιστίκια (Pistacia vera), μακαντάμια', soya_alerjisi: 'Σόγια (τόφου, σάλτσα σόγιας)', balik_alerjisi: 'Ψάρια',
      kabuklu_alerjisi: 'Καρκινοειδή (γαρίδες, καβούρια, αστακός)', yumusakca_alerjisi: 'Μαλάκια (μύδια, καλαμάρια, χταπόδι)',
      susam_alerjisi: 'Σπόροι σησαμιού (ταχίνι)', hardal_alerjisi: 'Σινάπι (μουστάρδα)', kereviz_alerjisi: 'Σέλινο (και σελινόριζα, αλάτι σέλινου)', aci_bakla_alerjisi: 'Λούπινο (αλεύρι λούπινου)',
    },
    sentences: {
      laktoz_intoleransi: ['Έχω δυσανεξία στη λακτόζη.', 'Υπάρχει επιλογή χωρίς λακτόζη; Μετράνε και το γάλα, η κρέμα γάλακτος, το γιαούρτι, ο ορός γάλακτος και το γάλα σε σκόνη.'],
    },
  },
  {
    code: 'bg', name: 'Български', nameTr: 'Bulgarca', reviewed: false,
    coeliac: 'Цьолиакия', allergy: 'Хранителна алергия',
    mustNot: 'Не трябва да яде:', medical: 'Това е медицинска необходимост, а не предпочитание.', ask: 'Моля, попитайте в кухнята и изберете отговор:',
    inside: 'Съдържа ли ястието, сосът или някоя готова съставка нещо от този списък?',
    touch: 'Възможно ли е при приготвянето или сервирането нещо от този списък да попадне в ястието, например от използвано олио за пържене, тиган, дъска за рязане или лъжица?',
    check: 'Ако не можете да проверите, изберете „Не знам“.',
    answers: { yes: 'Да', no: 'Не', unsure: 'Не знам' },
    foods: {
      colyak: 'Зърнени култури, съдържащи глутен: пшеница, шпелта, ръж, ечемик, овес и всичко от тях (брашно, хляб, макаронени изделия, галета, малц, соев сос с пшеница)',
      sut_alerjisi: 'Мляко и всичко от него (сирене, кашкавал, краве масло, сметана, кисело мляко, суроватка), също и мляко без лактоза', yumurta_alerjisi: 'Яйца и всичко от тях (майонеза с яйца)', yer_fistigi_alerjisi: 'Фъстъци',
      sert_kabuklu_alerjisi: 'Ядки: бадеми, лешници, орехи, кашу, пекан, бразилски орехи, шамфъстък, макадамия', soya_alerjisi: 'Соя (тофу, соев сос)', balik_alerjisi: 'Риба',
      kabuklu_alerjisi: 'Ракообразни (скариди, раци, омар)', yumusakca_alerjisi: 'Мекотели (миди, калмари, октопод)',
      susam_alerjisi: 'Сусамово семе (тахан)', hardal_alerjisi: 'Синап (горчица)', kereviz_alerjisi: 'Целина (стръкове, корен, сол с целина)', aci_bakla_alerjisi: 'Лупина (брашно от лупина)',
    },
    sentences: {
      laktoz_intoleransi: ['Имам непоносимост към лактоза.', 'Има ли вариант без лактоза? Важат и мляко, сметана, кисело мляко, суроватка и мляко на прах.'],
    },
  },
  {
    code: 'it', name: 'Italiano', nameTr: 'İtalyanca', reviewed: false,
    coeliac: 'Celiachia', allergy: 'Allergia alimentare',
    mustNot: 'Non può mangiare:', medical: 'È una necessità medica, non una preferenza.', ask: 'Per favore, chieda in cucina e selezioni una risposta:',
    inside: 'Il piatto, la salsa o gli ingredienti già pronti contengono qualcosa di questa lista?',
    touch: 'Durante la preparazione o il servizio, qualcosa di questa lista può finire nel piatto, per esempio da olio di frittura già usato, da una padella, da un tagliere o da un cucchiaio?',
    check: 'Se non può verificarlo, selezioni «Non lo so».',
    answers: { yes: 'Sì', no: 'No', unsure: 'Non lo so' },
    foods: {
      colyak: 'Cereali contenenti glutine: grano, farro, segale, orzo, avena e tutto ciò che ne deriva (farina, pane, pasta, pangrattato, malto, salsa di soia con grano)',
      sut_alerjisi: 'Latte e tutto ciò che ne deriva (formaggio, burro, panna, yogurt, siero di latte), anche il latte senza lattosio', yumurta_alerjisi: 'Uova e tutto ciò che ne deriva (maionese con uova)', yer_fistigi_alerjisi: 'Arachidi',
      sert_kabuklu_alerjisi: 'Frutta a guscio: mandorle, nocciole, noci, anacardi (noci di acagiù), noci di pecan, noci del Brasile, pistacchi, noci macadamia', soya_alerjisi: 'Soia (tofu, salsa di soia)', balik_alerjisi: 'Pesce',
      kabuklu_alerjisi: 'Crostacei (gamberi, granchio, astice)', yumusakca_alerjisi: 'Molluschi (cozze, calamari, polpo)',
      susam_alerjisi: 'Semi di sesamo (tahina)', hardal_alerjisi: 'Senape', kereviz_alerjisi: 'Sedano (anche sedano rapa e sale al sedano)', aci_bakla_alerjisi: 'Lupini (farina di lupini)',
    },
    sentences: {
      laktoz_intoleransi: ['Ho un’intolleranza al lattosio.', 'C’è un’alternativa senza lattosio? Contano anche latte, panna, yogurt, siero di latte e latte in polvere.'],
    },
  },
  {
    code: 'es', name: 'Español', nameTr: 'İspanyolca', reviewed: false,
    coeliac: 'Enfermedad celíaca', allergy: 'Alergia alimentaria',
    mustNot: 'No puede comer:', medical: 'Es una necesidad médica, no una preferencia.', ask: 'Por favor, pregunte en la cocina y seleccione una respuesta:',
    inside: '¿Contiene el plato, la salsa o algún ingrediente ya preparado algo de esta lista?',
    touch: 'Al prepararlo o servirlo, ¿puede llegar al plato algo de esta lista, por ejemplo por aceite de freír ya usado, una sartén, una tabla de cortar o una cuchara?',
    check: 'Si no puede comprobarlo, seleccione «No lo sé».',
    answers: { yes: 'Sí', no: 'No', unsure: 'No lo sé' },
    foods: {
      colyak: 'Cereales que contienen gluten: trigo, espelta, centeno, cebada, avena y todo lo que se hace con ellos (harina, pan, pasta, pan rallado, malta, salsa de soja con trigo)',
      sut_alerjisi: 'Leche y todo lo que se hace con ella (queso, mantequilla, nata, yogur, suero de leche), también la leche sin lactosa', yumurta_alerjisi: 'Huevos y todo lo que se hace con ellos (mayonesa con huevo)', yer_fistigi_alerjisi: 'Cacahuetes',
      sert_kabuklu_alerjisi: 'Frutos de cáscara: almendras, avellanas, nueces, anacardos, pacanas, nueces de Brasil, pistachos (alfóncigos), nueces de macadamia', soya_alerjisi: 'Soja (tofu, salsa de soja)', balik_alerjisi: 'Pescado',
      kabuklu_alerjisi: 'Crustáceos (gambas, cangrejo, bogavante)', yumusakca_alerjisi: 'Moluscos (mejillones, calamares, pulpo)',
      susam_alerjisi: 'Granos de sésamo (tahini)', hardal_alerjisi: 'Mostaza', kereviz_alerjisi: 'Apio (también apionabo y sal de apio)', aci_bakla_alerjisi: 'Altramuces (harina de altramuz)',
    },
    sentences: {
      laktoz_intoleransi: ['Tengo intolerancia a la lactosa.', '¿Hay una opción sin lactosa? También cuentan la leche, la nata, el yogur, el suero de leche y la leche en polvo.'],
    },
  },
  {
    code: 'fr', name: 'Français', nameTr: 'Fransızca', reviewed: false,
    coeliac: 'Maladie cœliaque', allergy: 'Allergie alimentaire',
    mustNot: 'Ne doit pas manger :', medical: 'C’est une nécessité médicale, pas une préférence.', ask: 'Merci de demander en cuisine et de sélectionner une réponse :',
    inside: 'Le plat, la sauce ou un produit déjà préparé contient-il un aliment de cette liste ?',
    touch: 'Pendant la préparation ou le service, un aliment de cette liste peut-il se retrouver dans le plat, par exemple par de l’huile de friture déjà utilisée, une poêle, une planche à découper ou une cuillère ?',
    check: 'Si vous ne pouvez pas vérifier, choisissez « Je ne sais pas ».',
    answers: { yes: 'Oui', no: 'Non', unsure: 'Je ne sais pas' },
    foods: {
      colyak: 'Céréales contenant du gluten : blé, épeautre, seigle, orge, avoine et tout ce qui en contient (farine, pain, pâtes, chapelure, malt, sauce soja au blé)',
      sut_alerjisi: 'Lait et tout ce qui en contient (fromage, beurre, crème, yaourt, lactosérum), même le lait sans lactose', yumurta_alerjisi: 'Œufs et tout ce qui en contient (mayonnaise aux œufs)', yer_fistigi_alerjisi: 'Arachides (cacahuètes)',
      sert_kabuklu_alerjisi: 'Fruits à coque : amandes, noisettes, noix, noix de cajou, noix de pécan, noix du Brésil, pistaches, noix de macadamia', soya_alerjisi: 'Soja (tofu, sauce soja)', balik_alerjisi: 'Poissons',
      kabuklu_alerjisi: 'Crustacés (crevettes, crabe, homard)', yumusakca_alerjisi: 'Mollusques (moules, calamars, poulpe)',
      susam_alerjisi: 'Graines de sésame (tahini)', hardal_alerjisi: 'Moutarde', kereviz_alerjisi: 'Céleri (branche, céleri-rave, sel de céleri)', aci_bakla_alerjisi: 'Lupin (farine de lupin)',
    },
    sentences: {
      laktoz_intoleransi: ['J’ai une intolérance au lactose.', 'Y a-t-il une option sans lactose ? Le lait, la crème, le yaourt, le lactosérum et le lait en poudre comptent aussi.'],
    },
  },
];

export const isFood = (id: string): id is Food => (FOODS as readonly string[]).includes(id);

/** What the person has, each once: "Coeliac disease · Food allergy". */
export function cardTitle(language: CardLanguage, foods: readonly Food[]): string {
  return [...new Set(foods.map((id) => (
    id === 'colyak' ? language.coeliac : language.allergy
  )))].join(' · ');
}
