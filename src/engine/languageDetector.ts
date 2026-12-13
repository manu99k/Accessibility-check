import { getAllLanguagePacks, type SupportedLanguageCode } from '../standards/languagePacks';

export type DetectedLangLabel = 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';

export interface TextLanguageDetection {
  language: DetectedLangLabel;
  primaryPack: SupportedLanguageCode;
  enScore: number;
  frScore: number;
  confidence: number;
  reason: string;
}

const FR_STRONG_INDICATORS = [
  'prénom',
  'prenom',
  'courriel',
  'téléphone',
  'telephone',
  'naissance',
  'obligatoire',
  'adresse',
  'code postal',
  'statut civil',
  'soumettre',
  'réinitialiser',
  'reinitialiser',
  'imprimer',
  'effacer',
  'cliquez ici',
  'oui',
  'non',
  'veuillez',
  'numéro',
  'numero',
  'aaaa-mm-jj',
  'jj/mm/aaaa',
  'entreprise',
  'employeur',
  'pays',
  'ville',
  'demande',
  'formulaire',
  'renseignements',
  'déclaration',
  'confirmation',
];

const EN_STRONG_INDICATORS = [
  'first name',
  'last name',
  'full name',
  'email',
  'phone',
  'telephone',
  'birth',
  'required',
  'mandatory',
  'address',
  'postal code',
  'zip code',
  'marital status',
  'submit',
  'reset',
  'print',
  'clear',
  'click here',
  'yes',
  'please',
  'number',
  'yyyy-mm-dd',
  'mm/dd/yyyy',
  'company',
  'employer',
  'country',
  'city',
  'application',
  'form',
  'information',
  'statement',
  'agreement',
];

const ACCENT_REGEX = /[éèêëàâçùûüîïôœæ«»]/i;

/**
 * Unicode-preserving lowercased token list. Preserves French accented letters cleanly.
 */
export function normalizeUnicodeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Detects language (EN / FR / BILINGUAL / UNKNOWN) of an arbitrary text snippet
 * such as a page, paragraph, visible field label, tooltip, or link text.
 */
export function detectTextLanguage(
  rawText: string,
  fallbackLang: SupportedLanguageCode = 'en'
): TextLanguageDetection {
  const text = (rawText || '').trim();
  if (!text) {
    return {
      language: 'UNKNOWN',
      primaryPack: fallbackLang,
      enScore: 0,
      frScore: 0,
      confidence: 0,
      reason: 'Empty text',
    };
  }

  const lower = text.toLowerCase();
  const words = normalizeUnicodeWords(text);
  const packs = getAllLanguagePacks();
  const enStopSet = new Set(packs.find((p) => p.code === 'en')?.stopWords ?? []);
  const frStopSet = new Set(packs.find((p) => p.code === 'fr')?.stopWords ?? []);

  let enScore = 0;
  let frScore = 0;

  for (const w of words) {
    if (enStopSet.has(w)) enScore += 1.2;
    if (frStopSet.has(w)) frScore += 1.2;
  }

  for (const phrase of FR_STRONG_INDICATORS) {
    if (lower.includes(phrase)) frScore += 2.5;
  }
  for (const phrase of EN_STRONG_INDICATORS) {
    if (lower.includes(phrase)) enScore += 2.5;
  }

  if (ACCENT_REGEX.test(text)) {
    frScore += 2.2;
  }

  // Word-level apostrophe elisions typical of French (l', d', n', s', qu', j')
  if (/\b(?:l|d|n|s|qu|j)'\p{L}+/iu.test(text)) {
    frScore += 2.0;
  }

  if (enScore === 0 && frScore === 0) {
    return {
      language: 'UNKNOWN',
      primaryPack: fallbackLang,
      enScore: 0,
      frScore: 0,
      confidence: 20,
      reason: 'No EN or FR lexical indicators matched',
    };
  }

  const total = enScore + frScore;
  const minRatio = Math.min(enScore, frScore) / Math.max(enScore, frScore, 1);

  // Bilingual when both EN and FR have substantial signals
  if (enScore >= 3.5 && frScore >= 3.5 && minRatio >= 0.42) {
    return {
      language: 'BILINGUAL',
      primaryPack: frScore > enScore ? 'fr' : 'en',
      enScore: Number(enScore.toFixed(1)),
      frScore: Number(frScore.toFixed(1)),
      confidence: 88,
      reason: `Substantial English (${enScore.toFixed(1)}) and French (${frScore.toFixed(1)}) signals present`,
    };
  }

  if (frScore > enScore) {
    const conf = Math.min(99, Math.max(55, Math.round((frScore / total) * 100)));
    return {
      language: 'FR',
      primaryPack: 'fr',
      enScore: Number(enScore.toFixed(1)),
      frScore: Number(frScore.toFixed(1)),
      confidence: conf,
      reason: `French indicators (${frScore.toFixed(1)} vs EN ${enScore.toFixed(1)})`,
    };
  }

  const conf = Math.min(99, Math.max(55, Math.round((enScore / total) * 100)));
  return {
    language: 'EN',
    primaryPack: 'en',
    enScore: Number(enScore.toFixed(1)),
    frScore: Number(frScore.toFixed(1)),
    confidence: conf,
    reason: `English indicators (${enScore.toFixed(1)} vs FR ${frScore.toFixed(1)})`,
  };
}

export function normalizeDeclaredLangCode(declaredLang: string | null | undefined): SupportedLanguageCode | null {
  if (!declaredLang) return null;
  const base = declaredLang.trim().toLowerCase().split(/[-_]/)[0];
  if (base === 'en') return 'en';
  if (base === 'fr') return 'fr';
  return null;
}

export function resolveFieldLanguageTag(
  labelText: string,
  tooltipText: string,
  docFallback: SupportedLanguageCode
): {
  fieldLang: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
  labelDet: TextLanguageDetection;
  tooltipDet: TextLanguageDetection;
  hasLangMismatch: boolean;
  mismatchDetail?: string;
} {
  const labelDet = detectTextLanguage(labelText, docFallback);
  const tooltipDet = detectTextLanguage(tooltipText, docFallback);

  let hasLangMismatch = false;
  let mismatchDetail: string | undefined;

  if (
    labelText.trim() &&
    tooltipText.trim() &&
    (labelDet.language === 'EN' || labelDet.language === 'FR') &&
    (tooltipDet.language === 'EN' || tooltipDet.language === 'FR') &&
    labelDet.language !== tooltipDet.language &&
    Math.max(labelDet.enScore, labelDet.frScore) >= 2 &&
    Math.max(tooltipDet.enScore, tooltipDet.frScore) >= 2
  ) {
    hasLangMismatch = true;
    mismatchDetail = `Visible label is ${labelDet.language} ("${labelText.trim()}") while /TU tooltip is ${tooltipDet.language} ("${tooltipText.trim()}").`;
  }

  const fieldLang: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN' =
    labelDet.language !== 'UNKNOWN'
      ? labelDet.language
      : tooltipDet.language !== 'UNKNOWN'
        ? tooltipDet.language
        : docFallback === 'fr'
          ? 'FR'
          : 'EN';

  return {
    fieldLang,
    labelDet,
    tooltipDet,
    hasLangMismatch,
    mismatchDetail,
  };
}
