/**
 * Roman Urdu / Hinglish pantry & cooking term map for query normalization.
 * Keep keys lowercase. Values are English equivalents appended/expanded before embedding.
 */
export const ROMAN_URDU_SYNONYMS = {
  // Staples & grains
  chawal: 'rice basmati',
  atta: 'whole wheat flour',
  aata: 'whole wheat flour',
  maida: 'refined flour',
  besan: 'gram flour',
  suji: 'semolina',
  sooji: 'semolina',
  daliya: 'broken wheat',
  roti: 'flatbread chapati',
  chapati: 'flatbread roti',
  naan: 'naan bread',
  paratha: 'paratha flatbread',
  seviyan: 'vermicelli',

  // Proteins
  murghi: 'chicken',
  murgh: 'chicken',
  murg: 'chicken',
  gosht: 'meat mutton beef',
  bakra: 'mutton goat',
  bakray: 'mutton goat',
  gaye: 'beef',
  keema: 'minced meat',
  qeema: 'minced meat',
  kaleji: 'liver',
  anda: 'egg',
  anday: 'eggs',
  machli: 'fish',
  machhli: 'fish',
  jhinga: 'prawns shrimp',
  jheenga: 'prawns shrimp',

  // Dairy
  dahi: 'yogurt',
  doodh: 'milk',
  dudh: 'milk',
  makhan: 'butter',
  makkhan: 'butter',
  malai: 'cream',
  ghee: 'ghee clarified butter',
  paneer: 'paneer cottage cheese',
  khoya: 'khoya milk solids',

  // Lentils & legumes
  daal: 'lentils dal',
  dal: 'lentils dal',
  masoor: 'red lentils',
  moong: 'yellow moong lentils',
  mung: 'yellow moong lentils',
  mash: 'black gram lentils',
  chana: 'chickpeas',
  chanay: 'chickpeas',
  channay: 'chickpeas',
  chole: 'chickpeas',
  lobia: 'black-eyed peas',
  rajma: 'red kidney beans',

  // Vegetables & fruits
  aloo: 'potato',
  alu: 'potato',
  pyaz: 'onion',
  piyaz: 'onion',
  tamatar: 'tomato',
  palak: 'spinach',
  saag: 'mustard greens spinach',
  sarson: 'mustard greens',
  gobi: 'cauliflower',
  gobhi: 'cauliflower',
  bhindi: 'okra',
  baingan: 'eggplant',
  matar: 'green peas',
  gajar: 'carrots',
  lauki: 'bottle gourd',
  kheera: 'cucumber',
  tinda: 'apple gourd',
  nimbu: 'lemon',
  leemu: 'lemon',
  aam: 'mango',
  seb: 'apple',
  kela: 'banana',
  khajoor: 'dates',

  // Spices, herbs & pantry
  adrak: 'ginger',
  adarak: 'ginger',
  lehsan: 'garlic',
  lehson: 'garlic',
  mirch: 'chili',
  mirchi: 'chili',
  dhania: 'coriander',
  pudina: 'mint',
  zeera: 'cumin',
  jeera: 'cumin',
  haldi: 'turmeric',
  namak: 'salt',
  cheeni: 'sugar',
  gur: 'jaggery',
  imli: 'tamarind',
  elaichi: 'cardamom',
  laung: 'cloves',
  darchini: 'cinnamon',
  ajwain: 'carom seeds',
  tel: 'cooking oil',
  badam: 'almonds',
  pista: 'pistachios',
  kishmish: 'raisins',

  // Meal/style descriptors
  chai: 'tea chai',
  sharbat: 'sweet drink cooler',
  meetha: 'sweet dessert',
  mithai: 'sweet dessert',
  teekha: 'spicy',
  masaledar: 'spicy masala',
  chatpata: 'tangy spicy',
  jhatpat: 'quick fast',
  jaldi: 'quick fast',
  nashta: 'breakfast',
  dopehar: 'lunch',
  raat: 'dinner',
};

const STOPWORDS = new Set([
  'ghar',
  'mein',
  'main',
  'hai',
  'hain',
  'aur',
  'kuch',
  'banao',
  'banani',
  'banana',
  'chahiye',
  'ke',
  'ka',
  'ki',
  'ko',
  'se',
  'par',
  'pe',
  'log',
  'logo',
  'banday',
  'the',
  'and',
  'with',
  'for',
  'have',
  'got',
  'some',
  'want',
  'make',
  'cook',
  'something',
  'please',
  'using',
  'only',
  'salt',
  'water',
]);

/**
 * Translate Roman Urdu/Hinglish pantry words in free text to English.
 * Returns { expandedText, englishTerms } where englishTerms are normalized keywords.
 */
export function expandRomanUrduQuery(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return { expandedText: '', englishTerms: [] };

  const tokens = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const translated = [];
  const englishTerms = [];

  for (const token of tokens) {
    if (ROMAN_URDU_SYNONYMS[token]) {
      const eng = ROMAN_URDU_SYNONYMS[token];
      translated.push(`${token} (${eng})`);
      for (const word of eng.split(/\s+/)) {
        if (word && !STOPWORDS.has(word)) englishTerms.push(word);
      }
    } else {
      translated.push(token);
      if (!STOPWORDS.has(token) && token.length >= 3 && !/^\d+$/.test(token)) {
        englishTerms.push(token);
      }
    }
  }

  return {
    expandedText: translated.join(' '),
    englishTerms: [...new Set(englishTerms)],
  };
}
