// CoinPeel · claim parser — turns one spoken sentence (Hindi, English, Hinglish, Bengali words)
// into structured, checkable claims. Deterministic: same words in, same claims out.

const MATERIALS = {
  cotton: ['cotton', 'sooti', 'suti', 'सूती', 'कॉटन', 'कपास', 'kapas', 'সুতি'],
  silk: ['silk', 'resham', 'reshmi', 'रेशम', 'रेशमी', 'सिल्क', 'রেশম', 'সিল্ক'],
  polyester: ['polyester', 'poly', 'पॉलिएस्टर', 'पोलिएस्टर', 'synthetic', 'सिंथेटिक'],
  wool: ['wool', 'woollen', 'woolen', 'oon', 'ooni', 'ऊन', 'ऊनी', 'উল'],
  leather: ['leather', 'chamda', 'chamra', 'चमड़ा', 'चमड़े', 'लेदर', 'চামড়া'],
  linen: ['linen', 'लिनन'],
  denim: ['denim', 'jeans', 'डेनिम'],
  rayon: ['rayon', 'viscose', 'रेयॉन', 'रेयान'],
  satin: ['satin', 'साटन'],
  georgette: ['georgette', 'जॉर्जेट'],
  khadi: ['khadi', 'खादी'],
  jute: ['jute', 'जूट', 'পাট'],
  paper: ['paper', 'kagaz', 'कागज़', 'कागज'],
  wood: ['wood', 'wooden', 'lakdi', 'लकड़ी'],
  plastic: ['plastic', 'प्लास्टिक'],
  steel: ['steel', 'स्टील', 'metal', 'धातु'],
};
// Purity words turn a material into a strong claim ("pure silk" vs "silk blend")
const PURE = ['pure', 'shuddh', 'shudh', 'asli', 'original', '100%', '100 percent', 'शुद्ध', 'असली', 'ओरिजिनल', 'पूरा', 'खांटी', 'খাঁটি'];
const BLEND = ['blend', 'mix', 'mixed', 'मिक्स', 'मिश्रित', 'मिश्रण'];

const CATEGORIES = {
  kurta: ['kurta', 'kurti', 'कुर्ता', 'कुर्ती', 'কুর্তা'],
  tshirt: ['t-shirt', 'tshirt', 't shirt', 'tee', 'टी-शर्ट', 'टीशर्ट', 'टी शर्ट'],
  shirt: ['shirt', 'शर्ट', 'कमीज़', 'कमीज', 'শার্ট'],
  saree: ['saree', 'sari', 'साड़ी', 'শাড়ি'],
  scarf: ['scarf', 'stole', 'dupatta', 'दुपट्टा', 'स्टोल', 'स्कार्फ', 'ওড়না'],
  dress: ['dress', 'frock', 'ड्रेस', 'फ्रॉक'],
  bag: ['bag', 'jhola', 'thaila', 'बैग', 'झोला', 'थैला', 'ব্যাগ'],
  wallet: ['wallet', 'purse', 'batua', 'बटुआ', 'पर्स', 'वॉलेट'],
  book: ['book', 'kitab', 'kitaab', 'किताब', 'पुस्तक', 'বই'],
  box: ['box', 'dabba', 'डिब्बा', 'बॉक्स'],
  towel: ['towel', 'tauliya', 'तौलिया'],
  bedsheet: ['bedsheet', 'chadar', 'चादर'],
  // bottoms and socks: named so a size word on them is never checked against a chest chart
  shorts: ['shorts', 'half pant', 'half-pant', 'nikkar', 'निक्कर', 'शॉर्ट्स', 'হাফপ্যান্ট', 'শর্টস'],
  trousers: ['trousers', 'pants', 'pant', 'pyjama', 'pajama', 'track pant', 'पैंट', 'पतलून', 'पायजामा', 'প্যান্ট'],
  socks: ['socks', 'sock', 'मोज़े', 'मोजे', 'मोज़ा', 'মোজা'],
};
export const GARMENTS = new Set(['kurta', 'tshirt', 'shirt', 'dress']);

const COLOURS = {
  red: ['red', 'laal', 'lal', 'लाल', 'মেরুন', 'লাল', 'maroon', 'मैरून'],
  blue: ['blue', 'neela', 'nila', 'नीला', 'नीले', 'नीली', 'indigo', 'navy', 'নীল'],
  green: ['green', 'hara', 'hari', 'हरा', 'हरी', 'हरे', 'সবুজ'],
  yellow: ['yellow', 'peela', 'pila', 'पीला', 'पीली', 'হলুদ', 'mustard', 'haldi'],
  black: ['black', 'kaala', 'kala', 'काला', 'काली', 'কালো'],
  white: ['white', 'safed', 'sफेद', 'सफ़ेद', 'सफेद', 'সাদা', 'off-white', 'cream'],
  pink: ['pink', 'gulabi', 'गुलाबी', 'গোলাপি'],
  brown: ['brown', 'bhura', 'भूरा', 'भूरी', 'বাদামি', 'tan'],
  orange: ['orange', 'narangi', 'नारंगी', 'केसरिया', 'saffron', 'কমলা'],
  purple: ['purple', 'baingani', 'बैंगनी', 'जामुनी', 'violet', 'বেগুনি'],
  grey: ['grey', 'gray', 'slate', 'सलेटी', 'ग्रे', 'ধূসর'],
};
const SIZES = [['XXL', ['xxl', '2xl', 'double xl', 'डबल एक्सएल']], ['XL', ['xl', 'extra large', 'एक्सएल', 'एक्स्ट्रा लार्ज']],
  ['L', ['large', 'लार्ज', 'बड़ा']], ['M', ['medium', 'मीडियम']], ['S', ['small', 'स्मॉल', 'छोटा']], ['XS', ['xs', 'extra small']]];

const HI_DIGITS = { '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9,
  '০': 0, '১': 1, '২': 2, '৩': 3, '৪': 4, '৫': 5, '৬': 6, '৭': 7, '৮': 8, '৯': 9 };   // Bengali digits too: '৪৫০ টাকা' is a price
const NUM_WORDS = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, das: 10, bees: 20, pachas: 50, sau: 100, hazaar: 1000, hazar: 1000, one: 1, two: 2, ten: 10, hundred: 100 };

const WORD_NUM = { 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'डेढ़': 1.5, 'ढाई': 2.5,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, dedh: 1.5, dhai: 2.5, one: 1, two: 2, three: 3, four: 4, five: 5, half: 0.5 };
const NUM_FOLLOW = '(?:मीटर|meter|metre|m|सौ|sau|hundred|हज़ार|हजार|hazaar|hazar|thousand|पीस|piece|pieces|इंच|inch|फुट|feet|foot)';
function words2num(s) {
  return s.replace(new RegExp(`(^|\\s)(${Object.keys(WORD_NUM).join('|')})\\s+(?=${NUM_FOLLOW}(\\s|$))`, 'g'), (m0, pre, w) => `${pre}${WORD_NUM[w]} `)
    .replace(/(\d+(?:\.\d+)?)\s?(?:सौ|sau|hundred)/g, (m0, n) => String(+n * 100)).replace(/(\d+(?:\.\d+)?)\s?(?:हज़ार|हजार|hazaar|hazar|thousand)/g, (m0, n) => String(+n * 1000))
    .replace(/(\d+(?:\.\d+)?)\s?(?:फुट|feet|foot)/g, (m0, n) => `${(+n * 30.48).toFixed(0)} cm`);
}
function norm(s) {
  const digits = (x) => x.replace(/[०-९০-৯]/g, (d) => HI_DIGITS[d]);
  // '₹1,299' and '1,29,999' are one number: drop grouping commas before commas become spaces
  const grouped = digits(s.toLowerCase()).replace(/(\d),(?=\d{2,3}(?!\d))/g, '$1').replace(/(\d),(?=\d{2,3}(?!\d))/g, '$1');
  return ' ' + digits(words2num(grouped)).replace(/rs\./g, 'rs ').replace(/[,!?।|"“”]/g, ' ').replace(/\s+/g, ' ') + ' ';
}
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Latin words need word boundaries; Devanagari/Bengali words match as substrings (inflections attach)
function hit(t, w) {
  if (/^[\x00-\x7f]+$/.test(w)) return new RegExp(`(^|[^a-z0-9])${esc(w)}($|[^a-z0-9])`).test(t);
  return t.includes(w);
}
function findAll(t, dict) { const out = []; for (const [k, ws] of Object.entries(dict)) for (const w of ws) if (hit(t, w)) { out.push(k); break; } return out; }

export function parseClaims(text) {
  const t = norm(text || '');
  const claims = { raw: (text || '').trim() };
  const cats = findAll(t, CATEGORIES);
  // "t-shirt" also contains "shirt": prefer the more specific
  claims.category = cats.includes('tshirt') ? 'tshirt' : cats[0] || null;
  const mats = findAll(t, MATERIALS);
  if (mats.length) {
    claims.material = mats[0];
    claims.material_pure = PURE.some((w) => hit(t, w)) && !BLEND.some((w) => hit(t, w));
    claims.material_blend = BLEND.some((w) => hit(t, w)) || mats.length > 1;
    claims.materials = mats;
  }
  const cols = findAll(t, COLOURS); if (cols.length) claims.colour = cols[0];
  // size labels: try the longest first so "xxl" doesn't read as "xl"
  const tz = t.replace(/\d+(?:\.\d+)?\s?(?:m|cm|mm|in|metre|meter|inch|inches)(?=\s)/g, ' ');
  for (const [lab, ws] of SIZES) { if (ws.some((w) => hit(tz, w)) || new RegExp(`(^|[^a-z])size ${lab.toLowerCase()}([^a-z]|$)`).test(tz) || new RegExp(`(^|\\s)${lab.toLowerCase()}(\\s|$)`).test(tz)) { claims.size = lab; break; } }
  // free-size claims
  if (/free size|फ्री साइज/.test(t)) claims.size = 'FREE';
  // price: ₹450, rs 450, 450 rupaye, 450 रुपये
  const pm = t.match(/(?:₹|rs\.?|inr)\s?(\d{2,6})/) || t.match(/(\d{2,6})\s?(?:rupees|rupaye|rupay|rupee|रुपये|रुपए|रुपया|रु|টাকা|taka)/);
  if (pm) claims.price = +pm[1];
  // dimensions: "30 cm", "12 inch", "2 metre", "30 by 20 cm", "30x20"
  const dims = [];
  const unitRe = /(\d+(?:\.\d+)?)\s?(?:x|by|×|बाय)?\s?(\d+(?:\.\d+)?)?\s?(cm|centimetre|centimeter|सेमी|सेंटीमीटर|inch|inches|इंच|in\b|"|m\b|metre|meter|मीटर|mm)/g;
  let m; while ((m = unitRe.exec(t))) {
    const unit = m[3]; const f = /inch|इंच|^in$|"/.test(unit) ? 2.54 : /^m$|metre|meter|मीटर/.test(unit) ? 100 : unit === 'mm' ? 0.1 : 1;
    dims.push(+(+m[1] * f).toFixed(1)); if (m[2]) dims.push(+(+m[2] * f).toFixed(1));
  }
  // '40 inch chest' / 'chest 40 inch' / 'छाती 40 इंच' is the round chest a garment fits, not a length of the item
  const ch = t.match(/(?:chest|छाती|সিনা|বুক)\s?(?:size\s)?(\d{2,3}(?:\.\d+)?)\s?(cm|सेमी|inch|inches|इंच|in|")?/) || t.match(/(\d{2,3}(?:\.\d+)?)\s?(cm|सेमी|inch|inches|इंच|in|")?\s?(?:chest|छाती|বুক)/);
  if (ch) { const v = +ch[1], cm = /cm|सेमी/.test(ch[2] || '') || (!ch[2] && v > 60) ? v : v * 2.54; claims.chest_cm = +cm.toFixed(1);
    const i = dims.findIndex((d) => Math.abs(d - claims.chest_cm) < 0.2); if (i >= 0) dims.splice(i, 1); }
  if (dims.length) claims.dims_cm = dims.sort((a, b) => b - a);
  const qty = t.match(/(\d+)\s?(?:pieces|piece|pcs|पीस)/); if (qty) claims.stock = +qty[1];
  // word numbers for price (e.g. "paanch sau") — simple, covers the common spoken forms
  if (!claims.price) { const wm = t.match(/(ek|do|teen|char|chaar|paanch|panch)\s(sau|hazaar|hazar)/); if (wm) claims.price = NUM_WORDS[wm[1]] * NUM_WORDS[wm[2]]; }
  claims.lang = /[ऀ-ॿ]/.test(text) ? 'hi' : /[ঀ-৿]/.test(text) ? 'bn' : 'en';
  return claims;
}

export const LEX = { MATERIALS, CATEGORIES, COLOURS };
