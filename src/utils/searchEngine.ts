import { GroupedItem, PriceRow, QualityGroup } from '../types/pricelist';

const BN_TO_EN_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

const EN_TO_BN_DIGITS: Record<string, string> = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

/**
 * Spoken Bangla & English number words -> numeric digits for sizes & rates
 */
const SPOKEN_NUMBER_WORDS: Array<[string, string]> = [
  ['শূন্য', '0'],
  ['জিরো', '0'],
  ['zero', '0'],
  ['আঠারো', '18'],
  ['আঠার', '18'],
  ['eighteen', '18'],
  ['উনিশ', '19'],
  ['nineteen', '19'],
  ['বিশ', '20'],
  ['কুড়ি', '20'],
  ['কুরি', '20'],
  ['twenty', '20'],
  ['বাইশ', '22'],
  ['twenty two', '22'],
  ['চব্বিশ', '24'],
  ['twenty four', '24'],
  ['ছাব্বিশ', '26'],
  ['twenty six', '26'],
  ['সাতাশ', '27'],
  ['twenty seven', '27'],
  ['আটাশ', '28'],
  ['আঠাশ', '28'],
  ['twenty eight', '28'],
  ['ত্রিশ', '30'],
  ['thirty', '30'],
  ['একত্রিশ', '31'],
  ['thirty one', '31'],
  ['বত্রিশ', '32'],
  ['thirty two', '32'],
  ['চৌত্রিশ', '34'],
  ['thirty four', '34'],
  ['ছত্রিশ', '36'],
  ['thirty six', '36'],
  ['আটত্রিশ', '38'],
  ['thirty eight', '38'],
  ['চল্লিশ', '40'],
  ['forty', '40'],
  ['চুয়াল্লিশ', '44'],
  ['forty four', '44'],
];

const VOICE_FILLER_TOKENS = new Set([
  'দাম',
  'কত',
  'দেখাও',
  'দেখান',
  'দেখব',
  'দাও',
  'বলো',
  'বলেন',
  'চাই',
  'লাগবে',
  'আছে',
  'নাকি',
  'price',
  'rate',
  'show',
  'list',
  'koto',
  'dam',
  'dekhao',
]);

/**
 * Exact bilingual / Banglish synonym groups.
 * Only matched by exact token/phrase equality (no accidental substring cross-matching).
 */
const SYNONYM_GROUPS: string[][] = [
  ['গেঞ্জি', 'genji', 'ganji', 'ganzi', 'genzi', 'vest', 'sando', 'tshirt', 't-shirt', 'গেঞ্জী'],
  ['মারজান', 'মার্জন', 'marjan', 'marzan', 'morjon', 'marjon', 'morzan', 'মার জান'],
  ['কর্নেল', 'cornel', 'kornel', 'konel', 'karnel', 'kurnel', 'colonel', 'koranel', 'কর্নেল'],
  ['গোল্ড', 'gold', 'গোন্ড', 'gond'],
  ['লন্ডন', 'london', 'londan', 'landon', 'লনডন'],
  ['বয়', 'boy', 'বয়জ', 'boys'],
  ['লন্ডন বয়', 'london boy', 'londonboy', 'londan boy', 'লন্ডনবয়'],
  ['আরএন', 'rn', 'r n', 'r.n', 'আর এন', 'round neck', 'গোল গলা', 'gol gola'],
  ['আরএনএস', 'rns', 'r n s', 'r.n.s', 'আর এন এস', 'rn special'],
  ['টেপ', 'tape', 'tp', 'টিপি', 'টি পি'],
  ['এরাবিয়ান', 'আরেবিয়ান', 'arabian', 'ar', 'এ আর', 'arabia'],
  ['রং', 'রঙ', 'rong', 'rang', 'color', 'colour', 'কালার', 'kalar', 'kalor', 'রঙ্গিন'],
  ['সাদা', 'white', 'sada', 'shada', 'offwhite'],
  ['প্রিন্ট', 'print', 'printed'],
  ['পোলো', 'polo', 'collar', 'কলার'],
  ['শার্ট', 'shirt', 'sart'],
  ['টি শার্ট', 'tshirt', 't-shirt', 't shirt', 'tee'],
  ['প্যান্ট', 'pant', 'pants', 'প্যান্টস'],
  ['হাফ', 'half', 'haf'],
  ['হাফ প্যান্ট', 'half pant', 'halfpant', 'shorts', 'short pant'],
  ['ট্রাউজার', 'trouser', 'trousers', 'trauzar', 'trauzer', 'lower', 'ট্রেজার'],
  ['জগার্স', 'joggers', 'jogger', 'জগার'],
  ['হুডি', 'hoodie', 'hudi', 'hudie'],
  ['জ্যাকেট', 'jacket', 'jaket'],
  ['পাঞ্জাবি', 'panjabi', 'punjabi', 'panjabe'],
  ['থ্রি পিস', 'three piece', 'threepiece', '3 piece', '3piece'],
  ['হাফ হাতা', 'half hata', 'half sleeve'],
  ['ফুল হাতা', 'full hata', 'full sleeve'],
  ['সুতি', 'cotton', 'suti', 'sooti', 'কটন'],
  ['ডেনিম', 'denim', 'jeans', 'জিন্স'],
  ['টুইল', 'twill'],
  ['টেরি', 'terry', 'teri'],
  ['চায়না', 'china', 'chaina', 'imported'],
  ['১নং', '1no', '1 no', '1st', 'first', 'special', 'এক নম্বর'],
  ['২নং', '2no', '2 no', '2nd', 'second', 'medium', 'দুই নম্বর'],
  ['৩নং', '3no', '3 no', '3rd', 'third', 'normal', 'তিন নম্বর'],
  ['ডজন', 'dozen', 'dojon', 'dzn', 'dz'],
  ['পিস', 'piece', 'pis', 'pice', 'pcs', 'pc'],
  ['এমএল', 'ml', 'm l', 'এম এল'],
  ['এসএমএল', 'sml', 's m l', 'এস এম এল'],
  ['এক্সএল', 'xl', 'x l', 'এক্স এল'],
  ['ছোট', 'choto', 'soto', 'small', 'kids', 'baby', 'বাচ্চা'],
  ['বড়', 'boro', 'big', 'large', 'adult'],
];

const BN_CHAR_PHONETIC: Record<string, string> = {
  ক: 'k',
  খ: 'k',
  গ: 'g',
  ঘ: 'g',
  ঙ: 'ng',
  চ: 's',
  ছ: 's',
  জ: 'j',
  ঝ: 'j',
  ঞ: 'n',
  ট: 't',
  ঠ: 't',
  ড: 'd',
  ঢ: 'd',
  ণ: 'n',
  ত: 't',
  থ: 't',
  দ: 'd',
  ধ: 'd',
  ন: 'n',
  প: 'p',
  ফ: 'f',
  ব: 'b',
  ভ: 'v',
  ম: 'm',
  য: 'j',
  র: 'r',
  ল: 'l',
  শ: 's',
  ষ: 's',
  স: 's',
  হ: 'h',
  'ড়': 'r',
  'ঢ়': 'r',
  'য়': 'y',
  'ং': 'ng',
  'ৎ': 't',
  অ: 'a',
  আ: 'a',
  ই: 'i',
  ঈ: 'i',
  উ: 'u',
  ঊ: 'u',
  এ: 'e',
  ঐ: 'oi',
  ও: 'o',
  ঔ: 'ou',
  'া': '',
  'ি': '',
  'ী': '',
  'ু': '',
  'ূ': '',
  'ৃ': 'r',
  'ে': '',
  'ৈ': '',
  'ো': '',
  'ৌ': '',
  '্': '',
  'ঁ': '',
  'ঃ': '',
  '়': '',
};

export function convertToEnDigit(str: string | number | null | undefined): string {
  return String(str ?? '').replace(/[০-৯]/g, (d) => BN_TO_EN_DIGITS[d] || d);
}

export function convertToBnDigit(str: string | number | null | undefined): string {
  return String(str ?? '').replace(/[0-9]/g, (d) => EN_TO_BN_DIGITS[d] || d);
}

export function roundMoney(value: unknown): number {
  const n = Number(convertToEnDigit(String(value ?? '')).replace(/[৳,\s]/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatNumberEn(value: number): string {
  const v = roundMoney(value);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: v % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(v);
}

export function formatTaka(value: number, useBanglaDigits = true): string {
  const formatted = formatNumberEn(value);
  return `৳ ${useBanglaDigits ? convertToBnDigit(formatted) : formatted}`;
}

const BN_LATIN_CONSONANTS: Record<string, string> = {
  ক: 'k',
  খ: 'kh',
  গ: 'g',
  ঘ: 'gh',
  ঙ: 'ng',
  চ: 'c',
  ছ: 'ch',
  জ: 'j',
  ঝ: 'jh',
  ঞ: 'n',
  ট: 't',
  ঠ: 'th',
  ড: 'd',
  ঢ: 'dh',
  ণ: 'n',
  ত: 't',
  থ: 'th',
  দ: 'd',
  ধ: 'dh',
  ন: 'n',
  প: 'p',
  ফ: 'f',
  ব: 'b',
  ভ: 'v',
  ম: 'm',
  য: 'j',
  র: 'r',
  ল: 'l',
  শ: 's',
  ষ: 's',
  স: 's',
  হ: 'h',
  'ড়': 'r',
  'ঢ়': 'r',
  'য়': 'y',
  'ৎ': 't',
};

const BN_LATIN_VOWEL_SIGNS: Record<string, string> = {
  'া': 'a',
  'ি': 'i',
  'ী': 'i',
  'ু': 'u',
  'ূ': 'u',
  'ৃ': 'ri',
  'ে': 'e',
  'ৈ': 'oi',
  'ো': 'o',
  'ৌ': 'ou',
};

const BN_LATIN_INDEP_VOWELS: Record<string, string> = {
  অ: 'o',
  আ: 'a',
  ই: 'i',
  ঈ: 'i',
  উ: 'u',
  ঊ: 'u',
  এ: 'e',
  ঐ: 'oi',
  ও: 'o',
  ঔ: 'ou',
};

/**
 * Converts Bengali words into approximate readable Banglish/Latin spelling (keeping vowels),
 * so typing prefixes like "lo", "lon", "cor", "mar", "ge", "tr", "pa" instantly matches
 * Bengali product names ("লন্ডন", "কর্নেল", "মারজান", "গেঞ্জি", "ট্রাউজার", "প্যান্ট") from the very first letters.
 */
export function toReadableLatin(raw: string): string {
  const clean = convertToEnDigit(raw)
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/ক্ষ/g, 'খ')
    .replace(/জ্ঞ/g, 'গ')
    .replace(/্যা/g, 'া')
    .replace(/্য/g, '');

  if (!clean) return '';

  const chars = Array.from(clean);
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    if (BN_LATIN_CONSONANTS[ch] !== undefined) {
      out += BN_LATIN_CONSONANTS[ch];
      if (next === '্') {
        i++; // conjunct — no inherent vowel
      } else if (next && BN_LATIN_VOWEL_SIGNS[next] !== undefined) {
        out += BN_LATIN_VOWEL_SIGNS[next];
        i++;
      } else if (next && (BN_LATIN_CONSONANTS[next] !== undefined || next === 'ং')) {
        // Inherent vowel between consonants or before অনুস্বার (e.g., লন্ডন -> london, রং -> rong)
        out += 'o';
      }
    } else if (BN_LATIN_INDEP_VOWELS[ch] !== undefined) {
      out += BN_LATIN_INDEP_VOWELS[ch];
    } else if (BN_LATIN_VOWEL_SIGNS[ch] !== undefined) {
      out += BN_LATIN_VOWEL_SIGNS[ch];
    } else if (ch === 'ং') {
      out += 'ng';
    } else if (ch === 'ঃ' || ch === 'ঁ' || ch === '়' || ch === '্') {
      // skip
    } else if (/[a-z0-9]/.test(ch)) {
      out += ch;
    } else {
      out += ' ';
    }
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function toPhoneticSkeleton(raw: string): string {
  // Handle ya-phala (্যা / ্য) and conjuncts before char-by-char mapping
  const clean = convertToEnDigit(raw)
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/ক্ষ/g, 'খ')
    .replace(/জ্ঞ/g, 'গ')
    .replace(/্যা/g, 'া')
    .replace(/্য/g, '');

  if (!clean) return '';

  let latinized = '';
  for (const ch of clean) {
    if (BN_CHAR_PHONETIC[ch] !== undefined) {
      latinized += BN_CHAR_PHONETIC[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      latinized += ch;
    } else {
      latinized += ' ';
    }
  }

  return latinized
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/sh|ch/g, 's')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/gh/g, 'g')
    .replace(/kh/g, 'k')
    .replace(/zh/g, 'j')
    .replace(/jh/g, 'j')
    .replace(/ce|ci|cy/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/\b([a-z]+)\b/g, (word) => {
      if (word.length <= 2) return word;
      const stripped = word[0] + word.slice(1).replace(/[aeiouy]/g, '');
      return stripped.length >= 2 ? stripped : word;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pronunciation-first Banglish key that aligns spoken/typed vowels across Bangla & English.
 * Example: "আনাস", "আনেস", "এনাস", "anas", "anes", "anis", "anash", "anesh", "onas", "enas" -> "ans"
 */
export function toPronunciationKey(raw: string): string {
  const clean = convertToEnDigit(raw)
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/['’`]s\b/g, '')
    .replace(/ক্ষ/g, 'খ')
    .replace(/জ্ঞ/g, 'গ')
    .replace(/্যা/g, 'া')
    .replace(/্য/g, '');

  if (!clean) return '';

  let latinized = '';
  for (const ch of clean) {
    if (BN_CHAR_PHONETIC[ch] !== undefined) {
      latinized += BN_CHAR_PHONETIC[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      latinized += ch;
    } else {
      latinized += ' ';
    }
  }

  return latinized
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/sh|ch|sch/g, 's')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/gh/g, 'g')
    .replace(/kh/g, 'k')
    .replace(/zh|jh/g, 'j')
    .replace(/ce|ci|cy/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/\b([a-z]+)\b/g, (word) => {
      if (word.length <= 2) return word;
      // Drop silent trailing 'h' after a vowel (e.g., salah -> sala, anasah -> anasa)
      let w = word.replace(/([aeiou])h$/i, '$1');
      // Fold initial vowel class so anas / enas / onas / inas / আনাস / এনাস align cleanly
      const head = /^[aeiouy]/.test(w[0]) ? 'a' : w[0];
      const tail = w.slice(1).replace(/[aeiouy]/g, '');
      const key = (head + tail).replace(/([a-z])\1+/g, '$1');
      return key.length >= 2 ? key : w;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Secondary soft consonant equivalence for Bangla/Banglish pronunciation drift:
 * handles v<->b (vai/bai), z/j<->s (marzan/marsan, trouser/traujar), f<->p.
 */
function toSoftConsonantKey(key: string): string {
  return key.replace(/v/g, 'b').replace(/j/g, 's').replace(/f/g, 'p').replace(/([a-z])\1+/g, '$1');
}

/**
 * Vowel-class normalized Banglish prefix key so partial typing like "ane", "ena", "ona", "morj"
 * matches "anas" ("আনাস") or "marjan" ("মারজান") immediately before the user finishes typing.
 */
function toBanglishVowelFold(raw: string): string {
  return toReadableLatin(raw)
    .replace(/\s+/g, '')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'v')
    .replace(/sh|ch/g, 's')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/gh/g, 'g')
    .replace(/kh/g, 'k')
    .replace(/zh|jh/g, 'j')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/[eo]/g, 'a')
    .replace(/u/g, 'a')
    .replace(/y/g, 'i')
    .replace(/([a-z])\1+/g, '$1');
}

export function normalizeSearch(str: string | number | null | undefined): string {
  let text = convertToEnDigit(String(str ?? '').normalize('NFKC').toLowerCase().trim())
    .replace(/['’`]s\b/g, '')
    .replace(/[ী]/g, 'ি')
    .replace(/[ূ]/g, 'ু')
    .replace(/[ৈ]/g, 'ে')
    .replace(/[ৌ]/g, 'ো')
    .replace(/ড়|ঢ়/g, 'র')
    .replace(/শ|ষ/g, 'স')
    .replace(/ণ/g, 'ন')
    .replace(/ৎ/g, 'ত')
    .replace(/ঙ/g, 'ং')
    .replace(/ঃ|ঁ|়/g, '')
    .replace(/[৳,.\-_/\\()[\]+&|·।?!;:'"“”‘’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [word, num] of SPOKEN_NUMBER_WORDS) {
    const wordNorm = word
      .toLowerCase()
      .replace(/[ী]/g, 'ি')
      .replace(/[ূ]/g, 'ু')
      .replace(/ড়|ঢ়/g, 'র')
      .replace(/শ|ষ/g, 'স')
      .replace(/ণ/g, 'ন')
      .replace(/ঙ/g, 'ং')
      .replace(/ঃ|ঁ|়/g, '');
    if (text.includes(wordNorm)) {
      text = text.replace(new RegExp(`(^|\\s)${wordNorm}(?=\\s|$)`, 'g'), `$1${num}`);
    }
  }

  return text.replace(/\s+/g, ' ').trim();
}

export function normalizeSearchLoose(str: string | number | null | undefined): string {
  return normalizeSearch(str)
    .replace(/[ািীুূৃেৈোৌ্]/g, '')
    .replace(/\s+/g, '');
}

/**
 * Precomputed synonym index for exact token/phrase lookup (zero accidental substring matching).
 */
interface NormalizedSynonymGroup {
  rawTerms: string[];
  normSet: Set<string>;
  compactSet: Set<string>;
  skelSet: Set<string>;
}

const NORMALIZED_SYNONYM_GROUPS: NormalizedSynonymGroup[] = SYNONYM_GROUPS.map((group) => {
  const normSet = new Set<string>();
  const compactSet = new Set<string>();
  const skelSet = new Set<string>();
  for (const term of group) {
    const n = normalizeSearch(term);
    if (!n) continue;
    normSet.add(n);
    compactSet.add(n.replace(/\s+/g, ''));
    const skel = toPhoneticSkeleton(term).replace(/\s+/g, '');
    if (skel.length >= 3) {
      skelSet.add(skel);
    }
  }
  return { rawTerms: group, normSet, compactSet, skelSet };
});

function expandTokenVariants(token: string): string[] {
  const norm = normalizeSearch(token);
  const compact = norm.replace(/\s+/g, '');
  const variants = new Set<string>();
  if (norm) variants.add(norm);
  if (compact) variants.add(compact);

  const latin = toReadableLatin(token).replace(/\s+/g, '');
  if (latin) {
    variants.add(latin);
  }

  const skel = toPhoneticSkeleton(token).replace(/\s+/g, '');
  if (skel.length >= 3) {
    variants.add(skel);
  }

  for (const group of NORMALIZED_SYNONYM_GROUPS) {
    const matched =
      group.normSet.has(norm) ||
      group.compactSet.has(compact) ||
      (skel.length >= 3 && group.skelSet.has(skel));

    if (matched) {
      for (const t of group.normSet) {
        variants.add(t);
        variants.add(t.replace(/\s+/g, ''));
      }
    }
  }

  return Array.from(variants).filter(Boolean);
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (a.length > b.length) {
    const tmp = a;
    a = b;
    b = tmp;
  }
  let prev = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    const cur = [j];
    for (let i = 1; i <= a.length; i++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[i] = Math.min(cur[i - 1] + 1, prev[i] + 1, prev[i - 1] + cost);
    }
    prev = cur;
  }
  return prev[a.length];
}

interface PreparedRow {
  haystackNorm: string;
  haystackCompact: string;
  haystackWords: string[];
  haystackWordSet: Set<string>;
  haystackLooseWords: string[];
  haystackLatinWords: string[];
  haystackDirectLatinWords: string[];
  haystackLatinSet: Set<string>;
  haystackFoldWords: string[];
  haystackPhoneticWords: string[];
  haystackPhoneticSet: Set<string>;
  haystackPronKeys: string[];
  haystackPronKeySet: Set<string>;
  haystackSoftPronKeys: string[];
  haystackSoftPronKeySet: Set<string>;
  nameNorm: string;
  namePronKeySet: Set<string>;
}

const preparedRowCache = new WeakMap<PriceRow, { sig: string; prepared: PreparedRow }>();

export function buildRowSearchBlob(row: PriceRow): string {
  return [
    row.menuGroup,
    row.category,
    row.itemName,
    row.quality,
    row.size,
    String(row.dozenPrice),
    String(row.piecePrice),
    convertToBnDigit(row.dozenPrice),
    convertToBnDigit(row.piecePrice),
    row.fabricNote,
  ]
    .filter(Boolean)
    .join(' ');
}

function prepareRowForSearch(row: PriceRow): PreparedRow {
  const blob = buildRowSearchBlob(row);
  const cached = preparedRowCache.get(row);
  if (cached && cached.sig === blob) return cached.prepared;

  const haystackNorm = normalizeSearch(blob);
  const haystackCompact = haystackNorm.replace(/\s+/g, '');
  const haystackWords = haystackNorm.split(' ').filter(Boolean);
  const haystackWordSet = new Set(haystackWords);
  const haystackLooseWords = haystackWords.map((w) => normalizeSearchLoose(w)).filter(Boolean);

  const latinWordsRaw = toReadableLatin(blob).split(' ').filter(Boolean);
  const haystackDirectLatinSet = new Set<string>();
  const haystackLatinSet = new Set<string>();
  const haystackFoldSet = new Set<string>();
  for (const lw of latinWordsRaw) {
    const lwNorm = lw.replace(/^c/g, 'k').replace(/[cq]/g, 'k').replace(/z/g, 'j');
    haystackDirectLatinSet.add(lw);
    haystackDirectLatinSet.add(lwNorm);
    haystackLatinSet.add(lw);
    haystackLatinSet.add(lwNorm);
    const f = toBanglishVowelFold(lw);
    if (f) haystackFoldSet.add(f);
  }

  // Index known synonym words for words present in this row so English/Bangla prefixes (e.g. "tro" -> ট্রাউজার) match on every keystroke
  for (const group of NORMALIZED_SYNONYM_GROUPS) {
    const hasWord = haystackWords.some((w) => group.normSet.has(w) || group.compactSet.has(w));
    if (hasWord) {
      for (const term of group.compactSet) {
        if (/^[a-z0-9]+$/.test(term) && term.length >= 3) {
          haystackLatinSet.add(term);
          const f = toBanglishVowelFold(term);
          if (f) haystackFoldSet.add(f);
        }
      }
    }
  }

  const haystackDirectLatinWords = Array.from(haystackDirectLatinSet);
  const haystackLatinWords = Array.from(haystackLatinSet);
  const haystackFoldWords = Array.from(haystackFoldSet);

  const phoneticAll = toPhoneticSkeleton(blob);
  const haystackPhoneticWords = phoneticAll.split(' ').filter(Boolean);
  const haystackPhoneticSet = new Set(haystackPhoneticWords);

  const pronAll = toPronunciationKey(blob);
  const haystackPronKeys = Array.from(new Set(pronAll.split(' ').filter(Boolean)));
  const haystackPronKeySet = new Set(haystackPronKeys);

  const haystackSoftPronKeys = Array.from(
    new Set(haystackPronKeys.map((k) => toSoftConsonantKey(k)).filter((k) => k.length >= 3))
  );
  const haystackSoftPronKeySet = new Set(haystackSoftPronKeys);

  const nameBlob = `${row.menuGroup} ${row.category} ${row.itemName}`;
  const nameNorm = normalizeSearch(nameBlob);
  const namePronKeySet = new Set(toPronunciationKey(nameBlob).split(' ').filter(Boolean));

  const prepared: PreparedRow = {
    haystackNorm,
    haystackCompact,
    haystackWords,
    haystackWordSet,
    haystackLooseWords,
    haystackLatinWords,
    haystackDirectLatinWords,
    haystackLatinSet,
    haystackFoldWords,
    haystackPhoneticWords,
    haystackPhoneticSet,
    haystackPronKeys,
    haystackPronKeySet,
    haystackSoftPronKeys,
    haystackSoftPronKeySet,
    nameNorm,
    namePronKeySet,
  };
  preparedRowCache.set(row, { sig: blob, prepared });
  return prepared;
}

function scoreVariantAgainstPrepared(
  variant: string,
  p: PreparedRow,
  allowFuzzy: boolean,
  isPrimaryUserToken: boolean,
  allowShortFuzzy = false
): number {
  if (!variant) return 0;
  const vCompact = variant.replace(/\s+/g, '');
  if (!vCompact) return 0;

  // 1. Exact word or numeric token match
  if (p.haystackWordSet.has(variant) || p.haystackWordSet.has(vCompact)) {
    return 1.0;
  }

  // 2. Numeric tokens stay exact so "24" matches size 24, not unrelated numbers
  if (/^\d+$/.test(vCompact)) {
    if (p.haystackWords.some((w) => w === vCompact)) return 1.0;
    if (vCompact.length >= 2 && p.haystackWords.some((w) => w.startsWith(vCompact))) return 0.88;
    return 0;
  }

  // 3. Instant prefix matching while typing (from character 1 for primary typed/spoken token!)
  const vLatin = toReadableLatin(variant)
    .replace(/\s+/g, '')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 'j');
  const vFold = toBanglishVowelFold(variant);

  if (vCompact.length <= 2) {
    if (!isPrimaryUserToken) {
      return p.haystackWords.some((w) => w === vCompact) ? 1.0 : 0;
    }
    if (p.haystackWords.some((w) => w.startsWith(vCompact))) {
      return vCompact.length === 2 ? 0.94 : 0.86;
    }
    if (vLatin && p.haystackLatinWords.some((lw) => lw.startsWith(vLatin))) {
      return vLatin.length === 2 ? 0.91 : 0.83;
    }
    if (vFold.length === 2 && p.haystackFoldWords.some((fw) => fw.startsWith(vFold))) {
      return 0.88;
    }
    return 0;
  }

  // 4. Exact readable Banglish match (e.g. "anas" === toReadableLatin("আনাস"))
  if (vLatin.length >= 3 && p.haystackLatinSet.has(vLatin)) {
    return 0.97;
  }

  // 5. Direct phrase/word prefix or substring match (variant length >= 3)
  if (p.haystackWords.some((w) => w.startsWith(vCompact))) {
    return 0.96;
  }
  if (variant.includes(' ') && p.haystackNorm.includes(variant)) {
    return 0.95;
  }
  if (vLatin.length >= 2 && p.haystackLatinWords.some((lw) => lw.startsWith(vLatin))) {
    return 0.93;
  }
  if (vCompact.length >= 4 && p.haystackCompact.includes(vCompact)) {
    return 0.92;
  }

  // 6. Cross-script Pronunciation Key match (e.g. anas / anes / anis / enas / onas <-> আনাস)
  const vPron = toPronunciationKey(variant).replace(/\s+/g, '');
  if (vPron.length >= 3) {
    if (p.haystackPronKeySet.has(vPron)) return 0.95;
    if (
      p.haystackPronKeys.some(
        (pk) => pk.startsWith(vPron) || (pk.length >= 4 && vPron.startsWith(pk))
      )
    ) {
      return 0.88;
    }
  }

  // 7. Vowel-folded Banglish match/prefix (e.g., "ane" -> "ana", "morj" -> "marj")
  if (vFold.length >= 3) {
    if (p.haystackFoldWords.some((fw) => fw === vFold)) return 0.93;
    if (isPrimaryUserToken && p.haystackFoldWords.some((fw) => fw.startsWith(vFold))) return 0.89;
  }

  // 8. Vowel-stripped Bengali loose word match (e.g. মারজান vs মর্জান)
  const vLoose = normalizeSearchLoose(variant);
  if (vLoose.length >= 2) {
    if (p.haystackLooseWords.some((w) => w === vLoose)) return 0.91;
    if (isPrimaryUserToken && p.haystackLooseWords.some((w) => w.startsWith(vLoose))) return 0.87;
  }

  // 9. Cross-script phonetic skeleton match (e.g., cornell/konel <-> কর্নেল, london <-> লন্ডন)
  const vPhonetic = toPhoneticSkeleton(variant).replace(/\s+/g, '');
  if (vPhonetic.length >= 3) {
    if (p.haystackPhoneticSet.has(vPhonetic)) return 0.92;
    if (
      p.haystackPhoneticWords.some(
        (pw) => pw.startsWith(vPhonetic) || (pw.length >= 4 && vPhonetic.startsWith(pw))
      )
    ) {
      return 0.85;
    }
  }

  // 10. Soft consonant equivalence (v<->b, z/j<->s, f<->p)
  const vSoft = vPron.length >= 3 ? toSoftConsonantKey(vPron) : '';
  if (vSoft.length >= 3 && p.haystackSoftPronKeySet.has(vSoft)) {
    return 0.87;
  }

  if (!allowFuzzy) return 0;

  // 11. Generous typo / voice-misrecognition fallback on the user's input
  const minFuzzyLen = allowShortFuzzy ? 3 : 4;
  let best = 0;
  if (vCompact.length >= minFuzzyLen) {
    const maxAllowed = vCompact.length <= 6 ? 1 : 2;
    const minRatio = vCompact.length <= 4 ? 0.65 : 0.7;

    for (let i = 0; i < p.haystackWords.length; i++) {
      const word = p.haystackWords[i];
      if (!word || word.length < 3 || /^\d+$/.test(word)) continue;
      if (Math.abs(word.length - vCompact.length) > maxAllowed) continue;

      const dist = levenshteinDistance(vCompact, word);
      const wordLoose = p.haystackLooseWords[i] || word;
      const looseDist =
        vLoose.length >= 3 && wordLoose.length >= 3
          ? levenshteinDistance(vLoose, wordLoose)
          : dist;
      const bestDist = Math.min(dist, looseDist);

      if (bestDist <= maxAllowed) {
        const ratio = 1 - bestDist / Math.max(vCompact.length, word.length);
        if (ratio >= minRatio && ratio > best) {
          best = ratio;
        }
      }
    }

    if (vLatin.length >= minFuzzyLen) {
      const lMaxAllowed = vLatin.length <= 6 ? 1 : 2;
      const lMinRatio = vLatin.length <= 4 ? 0.65 : 0.7;
      for (const lw of p.haystackDirectLatinWords) {
        if (!lw || lw.length < 3 || /^\d+$/.test(lw)) continue;
        if (Math.abs(lw.length - vLatin.length) > lMaxAllowed) continue;
        const lDist = levenshteinDistance(vLatin, lw);
        if (lDist <= lMaxAllowed) {
          const ratio = 1 - lDist / Math.max(vLatin.length, lw.length);
          if (ratio >= lMinRatio && ratio > best) {
            best = ratio;
          }
        }
      }
    }
  }

  // 12. Pronunciation & phonetic edit fallback for typos/voice errors
  const minPhoneticFuzzyLen = allowShortFuzzy ? 3 : 4;
  if (best < 0.78 && vPron.length >= minPhoneticFuzzyLen) {
    for (const pk of p.haystackPronKeys) {
      if (pk.length < 3 || /^\d+$/.test(pk)) continue;
      if (Math.abs(pk.length - vPron.length) > 1) continue;
      const pDist = levenshteinDistance(vPron, pk);
      if (pDist <= 1) {
        best = Math.max(best, vPron.length >= 4 ? 0.82 : 0.76);
      }
    }
  }

  if (best < 0.74 && vPhonetic.length >= minPhoneticFuzzyLen) {
    for (const pw of p.haystackPhoneticWords) {
      if (pw.length < 3 || /^\d+$/.test(pw)) continue;
      if (Math.abs(pw.length - vPhonetic.length) > 1) continue;
      const pDist = levenshteinDistance(vPhonetic, pw);
      if (pDist <= 1) {
        best = Math.max(best, vPhonetic.length >= 4 ? 0.8 : 0.72);
      }
    }
  }

  return best;
}

function tokenizeQuery(rawQuery: string): string[] {
  const qNorm = normalizeSearch(rawQuery);
  if (!qNorm) return [];
  const rawTokens = qNorm.split(' ').filter(Boolean);
  const meaningful = rawTokens.filter((t) => !VOICE_FILLER_TOKENS.has(t));
  return meaningful.length > 0 ? meaningful : rawTokens;
}

/**
 * Multi-token intelligent search scoring.
 * Automatically understands Bangla, English, Banglish, instant prefixes from char 1,
 * spoken numbers & phonetic equivalents without any manual language toggle.
 */
export function scoreRowMatch(row: PriceRow, rawQuery: string): number {
  const qNorm = normalizeSearch(rawQuery);
  if (!qNorm) return 1;

  if (
    qNorm === 'stock out' ||
    qNorm === 'স্টক শেষ' ||
    qNorm === 'শেষ' ||
    qNorm === 'out of stock'
  ) {
    return row.stockStatus === 'out' ? 1 : 0;
  }
  if (qNorm === 'কম' || qNorm === 'low stock' || qNorm === 'স্টক কম') {
    return row.stockStatus === 'low' ? 1 : 0;
  }

  const p = prepareRowForSearch(row);

  if (p.haystackNorm.includes(qNorm) && qNorm.length >= 3) {
    return 1;
  }

  const tokens = tokenizeQuery(rawQuery);
  if (!tokens.length) return 1;

  if (tokens.length >= 2) {
    const joined = tokens.join('');
    const joinedVariants = expandTokenVariants(joined);
    let joinedBest = 0;
    for (let idx = 0; idx < joinedVariants.length; idx++) {
      const s = scoreVariantAgainstPrepared(joinedVariants[idx], p, idx === 0, idx === 0, false);
      if (s > joinedBest) joinedBest = s;
    }
    if (joinedBest >= 0.88) {
      return joinedBest;
    }

    const fullPhraseVariants = expandTokenVariants(tokens.join(' '));
    for (const fv of fullPhraseVariants) {
      if (fv.includes(' ') && p.haystackNorm.includes(fv)) {
        return 0.98;
      }
    }
  }

  let totalScore = 0;
  for (const token of tokens) {
    const variants = expandTokenVariants(token);
    let tokenBest = 0;
    for (let idx = 0; idx < variants.length; idx++) {
      const s = scoreVariantAgainstPrepared(variants[idx], p, idx <= 2, idx <= 1, false);
      if (s > tokenBest) tokenBest = s;
      if (tokenBest >= 0.99) break;
    }
    if (tokenBest < 0.66) {
      return 0;
    }
    totalScore += tokenBest;
  }

  const firstTokenVariants = expandTokenVariants(tokens[0]);
  const firstPronKey = toPronunciationKey(tokens[0]).replace(/\s+/g, '');
  const primaryBoost =
    firstTokenVariants.some((v) => v.length >= 2 && p.nameNorm.includes(v)) ||
    (firstPronKey.length >= 3 && p.namePronKeySet.has(firstPronKey))
      ? 0.05
      : 0;

  return Math.min(1, totalScore / tokens.length + primaryBoost);
}

/**
 * Relaxed similarity scoring (matches if ANY meaningful token, typo, or phonetic word is close),
 * used for smart suggestions and typo/voice similar-table fallback.
 */
export function scoreRowSimilarity(row: PriceRow, rawQuery: string): number {
  const tokens = tokenizeQuery(rawQuery);
  if (!tokens.length) return 0;

  const p = prepareRowForSearch(row);

  let matchedSum = 0;
  let hits = 0;
  for (const token of tokens) {
    const variants = expandTokenVariants(token);
    let tokenBest = 0;
    for (let idx = 0; idx < variants.length; idx++) {
      const s = scoreVariantAgainstPrepared(variants[idx], p, idx <= 2, idx <= 1, true);
      if (s > tokenBest) tokenBest = s;
    }
    if (tokenBest >= 0.56) {
      matchedSum += tokenBest;
      hits++;
    }
  }

  if (hits === 0) return 0;
  return matchedSum / tokens.length;
}

/**
 * Chooses the SpeechRecognition alternative that best matches actual products in the sheet.
 */
export function pickBestVoiceTranscript(rows: PriceRow[], alternatives: string[]): string {
  const cleaned = alternatives.map((a) => a.trim()).filter(Boolean);
  if (cleaned.length <= 1) return cleaned[0] || '';

  let bestText = cleaned[0];
  let bestScore = -1;

  for (const alt of cleaned) {
    let strictMatches = 0;
    let maxStrictScore = 0;
    let simMatches = 0;
    let maxSimScore = 0;
    for (const row of rows) {
      const s = scoreRowMatch(row, alt);
      if (s > 0) {
        strictMatches++;
        if (s > maxStrictScore) maxStrictScore = s;
      } else {
        const sim = scoreRowSimilarity(row, alt);
        if (sim >= 0.56) {
          simMatches++;
          if (sim > maxSimScore) maxSimScore = sim;
        }
      }
    }
    const composite =
      strictMatches > 0
        ? maxStrictScore * 20 + Math.min(strictMatches, 6) * 0.5
        : simMatches > 0
          ? maxSimScore * 10 + Math.min(simMatches, 4) * 0.3
          : 0;
    if (composite > bestScore) {
      bestScore = composite;
      bestText = alt;
    }
  }

  return bestText;
}

export interface SearchSuggestion {
  label: string;
  query: string;
}

/**
 * Builds related & similar product suggestions right alongside a search or voice query.
 */
export function getSimilarSuggestions(
  rows: PriceRow[],
  rawQuery: string,
  limit = 8
): SearchSuggestion[] {
  const tokens = tokenizeQuery(rawQuery);
  if (!tokens.length) return [];

  const matchedRows: Array<{ row: PriceRow; score: number }> = [];
  for (const row of rows) {
    const strict = scoreRowMatch(row, rawQuery);
    const sim = strict > 0 ? strict : scoreRowSimilarity(row, rawQuery) * 0.88;
    if (sim >= 0.5) {
      matchedRows.push({ row, score: sim });
    }
  }

  matchedRows.sort((a, b) => b.score - a.score);

  const suggestions: SearchSuggestion[] = [];
  const seenQueries = new Set<string>();
  const currentNorm = normalizeSearch(rawQuery);

  const addSuggestion = (label: string, query: string) => {
    const qNorm = normalizeSearch(query);
    if (!qNorm || qNorm === currentNorm || seenQueries.has(qNorm)) return;
    seenQueries.add(qNorm);
    suggestions.push({ label, query });
  };

  const matchedCompanies = new Set<string>();
  const matchedMenus = new Set<string>();

  for (const { row } of matchedRows) {
    const company = row.category.trim();
    const sub = row.itemName.trim();
    const menu = row.menuGroup.trim();
    if (company) matchedCompanies.add(company);
    if (menu) matchedMenus.add(menu);

    const label = sub && sub !== company ? `${company} · ${sub}` : company;
    const queryStr = sub && sub !== company ? `${company} ${sub}` : company;
    addSuggestion(label, queryStr);
    if (suggestions.length >= limit) return suggestions;
  }

  for (const row of rows) {
    const company = row.category.trim();
    const sub = row.itemName.trim();
    if (!matchedCompanies.has(company)) continue;
    const label = sub && sub !== company ? `${company} · ${sub}` : company;
    const queryStr = sub && sub !== company ? `${company} ${sub}` : company;
    addSuggestion(label, queryStr);
    if (suggestions.length >= limit) return suggestions;
  }

  for (const row of rows) {
    const menu = row.menuGroup.trim();
    const company = row.category.trim();
    if (matchedMenus.size > 0 && !matchedMenus.has(menu)) continue;
    addSuggestion(company, company);
    if (suggestions.length >= limit) return suggestions;
  }

  return suggestions;
}

export function getProductGroupKey(row: PriceRow): string {
  const menu = row.menuGroup.trim();
  const product = row.category.trim() || 'সাধারণ আইটেম';
  const sub = row.itemName.trim();
  return `${menu}::${product}::${sub}`;
}

const SIZE_ORDER_MAP: Record<string, number> = {
  xxs: 1,
  xs: 2,
  s: 3,
  m: 4,
  l: 5,
  xl: 6,
  xxl: 7,
  '2xl': 7,
  '3xl': 8,
  xxxl: 8,
  free: 99,
};

export function compareSizes(a: string, b: string): number {
  const na = convertToEnDigit(a).trim().toLowerCase();
  const nb = convertToEnDigit(b).trim().toLowerCase();
  const matchA = na.match(/^(\d+(?:\.\d+)?)/);
  const matchB = nb.match(/^(\d+(?:\.\d+)?)/);
  if (matchA && matchB) {
    const diff = Number(matchA[1]) - Number(matchB[1]);
    if (diff !== 0) return diff;
    return na.localeCompare(nb);
  }
  if (matchA) return -1;
  if (matchB) return 1;
  const ordA = SIZE_ORDER_MAP[na] ?? 50;
  const ordB = SIZE_ORDER_MAP[nb] ?? 50;
  if (ordA !== ordB) return ordA - ordB;
  return na.localeCompare(nb);
}

export function compareQualities(a: string, b: string): number {
  const na = convertToEnDigit(a);
  const nb = convertToEnDigit(b);
  const mA = na.match(/\d+/);
  const mB = nb.match(/\d+/);
  if (mA && mB) return Number(mA[0]) - Number(mB[0]);
  if (mA) return -1;
  if (mB) return 1;
  return a.localeCompare(b, 'bn');
}

export function groupRowsByItem(rows: PriceRow[]): GroupedItem[] {
  const map = new Map<string, PriceRow[]>();

  for (const row of rows) {
    const key = `${row.category.trim()}::${row.itemName.trim()}`;
    const arr = map.get(key) || [];
    arr.push(row);
    map.set(key, arr);
  }

  const items: GroupedItem[] = [];

  for (const [key, itemRows] of map.entries()) {
    const qualityMap = new Map<string, PriceRow[]>();
    for (const r of itemRows) {
      const qKey = r.quality.trim() || 'স্ট্যান্ডার্ড';
      const arr = qualityMap.get(qKey) || [];
      arr.push(r);
      qualityMap.set(qKey, arr);
    }

    const qualities: QualityGroup[] = Array.from(qualityMap.entries())
      .sort(([qa], [qb]) => compareQualities(qa, qb))
      .map(([quality, qRows]) => {
        const sortedRows = [...qRows].sort((r1, r2) => compareSizes(r1.size, r2.size));
        const dozens = sortedRows.map((r) => r.dozenPrice).filter((p) => p > 0);
        const pieces = sortedRows.map((r) => r.piecePrice).filter((p) => p > 0);
        return {
          quality,
          rows: sortedRows,
          minDozen: dozens.length ? Math.min(...dozens) : 0,
          maxDozen: dozens.length ? Math.max(...dozens) : 0,
          minPiece: pieces.length ? Math.min(...pieces) : 0,
          maxPiece: pieces.length ? Math.max(...pieces) : 0,
        };
      });

    const allDozens = itemRows.map((r) => r.dozenPrice).filter((p) => p > 0);
    const allPieces = itemRows.map((r) => r.piecePrice).filter((p) => p > 0);
    const first = itemRows[0];
    const fabricNote =
      itemRows.find((r) => r.fabricNote.trim())?.fabricNote.trim() || '';

    items.push({
      key,
      menuGroup: first.menuGroup,
      category: first.category,
      itemName: first.itemName,
      fabricNote,
      qualities,
      allRows: itemRows,
      minDozen: allDozens.length ? Math.min(...allDozens) : 0,
      maxDozen: allDozens.length ? Math.max(...allDozens) : 0,
      minPiece: allPieces.length ? Math.min(...allPieces) : 0,
      maxPiece: allPieces.length ? Math.max(...allPieces) : 0,
      totalVariants: itemRows.length,
    });
  }

  return items;
}
