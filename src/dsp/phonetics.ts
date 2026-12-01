import { FormantTriple, PhonemeCategory, SpeakerModel, VowelKey } from './types';

export const DEFAULT_TURKISH_FORMANTS: Record<VowelKey, FormantTriple> = {
  a: [730, 1090, 2440],
  e: [530, 1840, 2480],
  ı: [390, 1520, 2460],
  i: [290, 2240, 2960],
  o: [540, 860, 2400],
  ö: [450, 1460, 2360],
  u: [320, 840, 2260],
  ü: [300, 1780, 2320],
};

export const VOWEL_DESCRIPTIONS: Record<
  VowelKey,
  { backness: 'Kalın' | 'İnce'; rounding: 'Düz' | 'Yuvarlak'; height: 'Geniş' | 'Dar'; example: string }
> = {
  a: { backness: 'Kalın', rounding: 'Düz', height: 'Geniş', example: 'ağaç' },
  e: { backness: 'İnce', rounding: 'Düz', height: 'Geniş', example: 'evet' },
  ı: { backness: 'Kalın', rounding: 'Düz', height: 'Dar', example: 'ılık' },
  i: { backness: 'İnce', rounding: 'Düz', height: 'Dar', example: 'isim' },
  o: { backness: 'Kalın', rounding: 'Yuvarlak', height: 'Geniş', example: 'oyun' },
  ö: { backness: 'İnce', rounding: 'Yuvarlak', height: 'Geniş', example: 'örnek' },
  u: { backness: 'Kalın', rounding: 'Yuvarlak', height: 'Dar', example: 'uyku' },
  ü: { backness: 'İnce', rounding: 'Yuvarlak', height: 'Dar', example: 'üzüm' },
};

export interface ConsonantArticulation {
  category: PhonemeCategory;
  voiced: boolean;
  /** Locus targets [F1, F2, F3] for coarticulation with neighboring vowels */
  locus: FormantTriple;
  /** Base duration in seconds */
  durationSec: number;
  /** Frication / burst center frequency (Hz) */
  noiseFreq: number;
  /** Noise amplitude factor relative to vowel */
  noiseGain: number;
  /** Voicing bar amplitude factor (0 for voiceless) */
  voiceGain: number;
  /** Closure ratio [0..1] for stops before burst */
  closureRatio: number;
  /** Nasal anti-resonance damping factor */
  nasalDamp: number;
  note: string;
}

export const CONSONANT_MAP: Record<string, ConsonantArticulation> = {
  // Bilabial stops & nasal (F2 locus ~750 Hz)
  b: {
    category: 'voiced_stop',
    voiced: true,
    locus: [240, 820, 2200],
    durationSec: 0.062,
    noiseFreq: 1100,
    noiseGain: 0.14,
    voiceGain: 0.58,
    closureRatio: 0.55,
    nasalDamp: 0,
    note: 'Dudak patlamalı (ötümlü)',
  },
  p: {
    category: 'voiceless_stop',
    voiced: false,
    locus: [260, 820, 2200],
    durationSec: 0.074,
    noiseFreq: 1400,
    noiseGain: 0.28,
    voiceGain: 0,
    closureRatio: 0.58,
    nasalDamp: 0,
    note: 'Dudak patlamalı (ötümsüz)',
  },
  m: {
    category: 'nasal',
    voiced: true,
    locus: [260, 920, 2250],
    durationSec: 0.072,
    noiseFreq: 700,
    noiseGain: 0.03,
    voiceGain: 0.78,
    closureRatio: 0,
    nasalDamp: 0.55,
    note: 'Dudak genizsil (nazal)',
  },

  // Alveolar / dental stops, nasals, liquids, fricatives (F2 locus ~1750 Hz)
  d: {
    category: 'voiced_stop',
    voiced: true,
    locus: [240, 1750, 2550],
    durationSec: 0.058,
    noiseFreq: 2600,
    noiseGain: 0.16,
    voiceGain: 0.56,
    closureRatio: 0.52,
    nasalDamp: 0,
    note: 'Dişyuvasıl patlamalı (ötümlü)',
  },
  t: {
    category: 'voiceless_stop',
    voiced: false,
    locus: [260, 1750, 2550],
    durationSec: 0.072,
    noiseFreq: 3400,
    noiseGain: 0.34,
    voiceGain: 0,
    closureRatio: 0.56,
    nasalDamp: 0,
    note: 'Dişyuvasıl patlamalı (ötümsüz)',
  },
  n: {
    category: 'nasal',
    voiced: true,
    locus: [270, 1680, 2520],
    durationSec: 0.07,
    noiseFreq: 900,
    noiseGain: 0.03,
    voiceGain: 0.78,
    closureRatio: 0,
    nasalDamp: 0.52,
    note: 'Dişyuvasıl genizsil (nazal)',
  },
  l: {
    category: 'liquid',
    voiced: true,
    locus: [360, 1480, 2650],
    durationSec: 0.068,
    noiseFreq: 1600,
    noiseGain: 0.04,
    voiceGain: 0.86,
    closureRatio: 0,
    nasalDamp: 0.12,
    note: 'Akıcı yan ünsüz',
  },
  r: {
    category: 'liquid',
    voiced: true,
    locus: [380, 1380, 1850],
    durationSec: 0.064,
    noiseFreq: 2100,
    noiseGain: 0.12,
    voiceGain: 0.82,
    closureRatio: 0.18,
    nasalDamp: 0,
    note: 'Tek çarpmalı titrek ünsüz',
  },

  // Labiodental & alveolar/palatal fricatives & affricates
  v: {
    category: 'voiced_fricative',
    voiced: true,
    locus: [310, 1100, 2300],
    durationSec: 0.07,
    noiseFreq: 2400,
    noiseGain: 0.24,
    voiceGain: 0.65,
    closureRatio: 0,
    nasalDamp: 0,
    note: 'Dudak-diş sürtünmeli (ötümlü)',
  },
  f: {
    category: 'voiceless_fricative',
    voiced: false,
    locus: [320, 1150, 2350],
    durationSec: 0.084,
    noiseFreq: 4200,
    noiseGain: 0.36,
    voiceGain: 0,
    closureRatio: 0,
    nasalDamp: 0,
    note: 'Dudak-diş sürtünmeli (ötümsüz)',
  },
  z: {
    category: 'voiced_fricative',
    voiced: true,
    locus: [290, 1680, 2580],
    durationSec: 0.074,
    noiseFreq: 4600,
    noiseGain: 0.3,
    voiceGain: 0.62,
    closureRatio: 0,
    nasalDamp: 0,
    note: 'Islıklı sürtünmeli (ötümlü)',
  },
  s: {
    category: 'voiceless_fricative',
    voiced: false,
    locus: [300, 1720, 2600],
    durationSec: 0.09,
    noiseFreq: 5600,
    noiseGain: 0.44,
    voiceGain: 0,
    closureRatio: 0,
    nasalDamp: 0,
    note: 'Islıklı sürtünmeli (ötümsüz)',
  },
  j: {
    category: 'voiced_fricative',
    voiced: true,
    locus: [300, 2050, 2700],
    durationSec: 0.076,
    noiseFreq: 3100,
    noiseGain: 0.28,
    voiceGain: 0.62,
    closureRatio: 0,
    nasalDamp: 0,
    note: 'Öndamaksıl sürtünmeli (ötümlü)',
  },
  ş: {
    category: 'voiceless_fricative',
    voiced: false,
    locus: [310, 2080, 2720],
    durationSec: 0.092,
    noiseFreq: 3600,
    noiseGain: 0.42,
    voiceGain: 0,
    closureRatio: 0,
    nasalDamp: 0,
    note: 'Öndamaksıl sürtünmeli (ötümsüz)',
  },
  c: {
    category: 'voiced_stop',
    voiced: true,
    locus: [280, 2100, 2720],
    durationSec: 0.074,
    noiseFreq: 3100,
    noiseGain: 0.24,
    voiceGain: 0.56,
    closureRatio: 0.38,
    nasalDamp: 0,
    note: 'Patlamalı-sürtünmeli (ötümlü)',
  },
  ç: {
    category: 'voiceless_stop',
    voiced: false,
    locus: [290, 2120, 2740],
    durationSec: 0.088,
    noiseFreq: 3800,
    noiseGain: 0.38,
    voiceGain: 0,
    closureRatio: 0.4,
    nasalDamp: 0,
    note: 'Patlamalı-sürtünmeli (ötümsüz)',
  },

  // Palatal glide & velar/glottal
  y: {
    category: 'glide',
    voiced: true,
    locus: [270, 2280, 3020],
    durationSec: 0.066,
    noiseFreq: 2200,
    noiseGain: 0.04,
    voiceGain: 0.92,
    closureRatio: 0,
    nasalDamp: 0,
    note: 'Öndamak yarı-ünlü kayması',
  },
  g: {
    category: 'voiced_stop',
    voiced: true,
    locus: [250, 1450, 2320],
    durationSec: 0.064,
    noiseFreq: 1900,
    noiseGain: 0.16,
    voiceGain: 0.56,
    closureRatio: 0.52,
    nasalDamp: 0,
    note: 'Art/öndamak patlamalı (ötümlü)',
  },
  k: {
    category: 'voiceless_stop',
    voiced: false,
    locus: [260, 1500, 2350],
    durationSec: 0.076,
    noiseFreq: 2300,
    noiseGain: 0.34,
    voiceGain: 0,
    closureRatio: 0.55,
    nasalDamp: 0,
    note: 'Art/öndamak patlamalı (ötümsüz)',
  },
  h: {
    category: 'voiceless_fricative',
    voiced: false,
    locus: [480, 1380, 2420],
    durationSec: 0.068,
    noiseFreq: 2000,
    noiseGain: 0.3,
    voiceGain: 0.15,
    closureRatio: 0,
    nasalDamp: 0,
    note: 'Gırtlak sürtünmeli (aspirasyon)',
  },
};

export function isTurkishVowel(ch: string): ch is VowelKey {
  return ch === 'a' || ch === 'e' || ch === 'ı' || ch === 'i' || ch === 'o' || ch === 'ö' || ch === 'u' || ch === 'ü';
}

export function resolveBaseVowel(ch: string): VowelKey | null {
  if (isTurkishVowel(ch)) return ch;
  if (ch === 'â') return 'a';
  if (ch === 'î') return 'i';
  if (ch === 'û') return 'u';
  return null;
}

export function normalizeTurkishText(text: string): string {
  return text.toLocaleLowerCase('tr-TR').trim();
}

export interface PlannedUnit {
  symbol: string;
  rawChar: string;
  category: PhonemeCategory;
  durationSec: number;
  formants: FormantTriple;
  voiced: boolean;
  voiceGain: number;
  noiseGain: number;
  noiseFreq: number;
  closureRatio: number;
  nasalDamp: number;
  stress: number;
  note: string;
}

const FRONT_VOWELS = new Set<VowelKey>(['e', 'i', 'ö', 'ü']);

/**
 * Converts Turkish text into an acoustically aware sequence of articulatory units:
 * - Implements `ğ` (yumuşak g) as compensatory vowel lengthening + palatal/velar glide rather than silence.
 * - Supports Turkish circumflex vowels (â, î, û) with palatalized fronting and lengthening.
 * - Adapts velar/glide formants (`k, g, l`) toward neighboring front/back vowels (Turkish vowel harmony coarticulation).
 * - Assigns Turkish word-final / phrase-initial prosodic stress weights.
 */
export function planTurkishPhonemes(text: string, speaker: SpeakerModel): PlannedUnit[] {
  const norm = normalizeTurkishText(text);
  const chars = Array.from(norm);
  const units: PlannedUnit[] = [];

  // Pre-compute word boundaries for final-syllable Turkish stress
  const isWordChar = (c: string) => resolveBaseVowel(c) !== null || c === 'ğ' || Boolean(CONSONANT_MAP[c]);

  let lastVowel: VowelKey = 'a';
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const next = chars[i + 1] ?? '';
    const prev = chars[i - 1] ?? '';
    const baseVowel = resolveBaseVowel(c);

    if (baseVowel) {
      const isCircumflex = c === 'â' || c === 'î' || c === 'û';
      lastVowel = baseVowel;
      const isFollowedBySoftG = next === 'ğ';
      // Check if this is the final vowel of the word (typical Turkish primary stress)
      let j = i + 1;
      let isLastVowelInWord = true;
      while (j < chars.length && isWordChar(chars[j])) {
        if (resolveBaseVowel(chars[j]) !== null) {
          isLastVowelInWord = false;
          break;
        }
        j++;
      }

      const baseDur = isFollowedBySoftG
        ? 0.165
        : isCircumflex
        ? 0.145
        : isLastVowelInWord
        ? 0.132
        : 0.108;
      const rawFormants = speaker.formants[baseVowel] ?? DEFAULT_TURKISH_FORMANTS.a;
      const targetFormants: FormantTriple = [...rawFormants] as FormantTriple;
      if (isCircumflex && (c === 'â' || c === 'û')) {
        targetFormants[1] = Math.min(2300, targetFormants[1] + 220);
      }

      units.push({
        symbol: isFollowedBySoftG ? `${c}:` : c,
        rawChar: c,
        category: 'vowel',
        durationSec: baseDur,
        formants: targetFormants,
        voiced: true,
        voiceGain: 1.0,
        noiseGain: 0,
        noiseFreq: 2200,
        closureRatio: 0,
        nasalDamp: 0,
        stress: isLastVowelInWord ? 1.12 : 0.96,
        note: isFollowedBySoftG
          ? `Ünlü (${c}) + ğ uzatmalı geçiş`
          : isCircumflex
          ? `Düzeltme işaretli uzun/inceltilmiş ünlü (${c})`
          : isLastVowelInWord
          ? `Vurgulu hece ünlüsü (${c})`
          : `Ünlü (${c})`,
      });
    } else if (c === 'ğ') {
      // Optimized `ğ`: smooth vocalic glide toward following vowel (or gentle palatal raise after front vowel)
      const nextVowel = resolveBaseVowel(next);
      const prevF = speaker.formants[lastVowel] ?? DEFAULT_TURKISH_FORMANTS.a;
      let glideFormants: FormantTriple;
      if (nextVowel) {
        const nextF = speaker.formants[nextVowel];
        glideFormants = [
          Math.round((prevF[0] + nextF[0]) * 0.5),
          Math.round((prevF[1] + nextF[1]) * 0.5 + (FRONT_VOWELS.has(lastVowel) ? 140 : -60)),
          Math.round((prevF[2] + nextF[2]) * 0.5),
        ];
      } else {
        glideFormants = [
          Math.max(260, prevF[0] - 30),
          FRONT_VOWELS.has(lastVowel) ? Math.min(2450, prevF[1] + 220) : Math.max(820, prevF[1] - 70),
          prevF[2],
        ];
      }

      units.push({
        symbol: 'ğ',
        rawChar: 'ğ',
        category: 'soft_g',
        durationSec: 0.058,
        formants: glideFormants,
        voiced: true,
        voiceGain: 0.88,
        noiseGain: speaker.breathiness * 1.15,
        noiseFreq: 1800,
        closureRatio: 0,
        nasalDamp: 0.06,
        stress: 0.94,
        note: nextVowel ? `ğ sesli kayması (${lastVowel} → ${nextVowel})` : `ğ sesli uzatması (${lastVowel}:)`,
      });
    } else if (CONSONANT_MAP[c]) {
      const spec = CONSONANT_MAP[c];
      // Context-sensitive velar/lateral fronting in Turkish front-vowel environment
      const contextVowel = resolveBaseVowel(next) ?? resolveBaseVowel(prev) ?? lastVowel;
      const isFrontContext = FRONT_VOWELS.has(contextVowel);
      const locus: FormantTriple = [...spec.locus] as FormantTriple;
      if ((c === 'k' || c === 'g' || c === 'l') && isFrontContext) {
        locus[1] = Math.min(2250, locus[1] + 420);
        locus[2] = Math.min(2900, locus[2] + 240);
      }

      units.push({
        symbol: c,
        rawChar: c,
        category: spec.category,
        durationSec: spec.durationSec,
        formants: locus,
        voiced: spec.voiced,
        voiceGain: spec.voiceGain,
        noiseGain: spec.noiseGain,
        noiseFreq: spec.noiseFreq,
        closureRatio: spec.closureRatio,
        nasalDamp: spec.nasalDamp,
        stress: 0.9,
        note: spec.note,
      });
    } else if (c === ',' || c === ';' || c === ':') {
      units.push({
        symbol: c,
        rawChar: c,
        category: 'pause',
        durationSec: 0.11,
        formants: speaker.formants[lastVowel] ?? DEFAULT_TURKISH_FORMANTS.a,
        voiced: false,
        voiceGain: 0,
        noiseGain: 0,
        noiseFreq: 1000,
        closureRatio: 1,
        nasalDamp: 0,
        stress: 0,
        note: 'Kısa nefes durağı',
      });
    } else if (c === '.' || c === '!' || c === '?') {
      units.push({
        symbol: c,
        rawChar: c,
        category: 'pause',
        durationSec: 0.14,
        formants: speaker.formants[lastVowel] ?? DEFAULT_TURKISH_FORMANTS.a,
        voiced: false,
        voiceGain: 0,
        noiseGain: 0,
        noiseFreq: 1000,
        closureRatio: 1,
        nasalDamp: 0,
        stress: 0,
        note: 'Cümle sonu durağı',
      });
    } else if (c === ' ') {
      // Short micro-boundary between words (does not drop voicing abruptly if coarticulated)
      units.push({
        symbol: '·',
        rawChar: ' ',
        category: 'pause',
        durationSec: 0.036,
        formants: speaker.formants[lastVowel] ?? DEFAULT_TURKISH_FORMANTS.a,
        voiced: false,
        voiceGain: 0,
        noiseGain: 0,
        noiseFreq: 1000,
        closureRatio: 1,
        nasalDamp: 0,
        stress: 0,
        note: 'Sözcük arası',
      });
    }
  }

  return units;
}
