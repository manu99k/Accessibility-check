import enPack from './en.json';
import frPack from './fr.json';

export type SupportedLanguageCode = 'en' | 'fr';

export interface LanguagePack {
  code: SupportedLanguageCode;
  displayName: string;
  badge: 'EN' | 'FR';
  stopWords: string[];
  accentCharacters: string[];
  genericLinkPhrases: string[];
  genericAltPhrases: string[];
  vagueFieldPatterns: string[];
  bareVagueButtonNames: string[];
  meaningfulButtonKeywords: string[];
  requiredWords: string[];
  yesNoOptions: string[];
  dateFieldKeywords: string[];
  dateFormatHints: string[];
  phoneFieldKeywords: string[];
  phoneFormatHints: string[];
  postalFieldKeywords: string[];
  postalFormatHints: string[];
  personalDataPurposes: Array<{ purpose: string; patterns: string[] }>;
  financialLegalPersonalKeywords: string[];
  reviewConfirmKeywords: string[];
  errorKeywords: string[];
  errorSuggestionKeywords: string[];
}

export const LANGUAGE_PACKS: Record<SupportedLanguageCode, LanguagePack> = {
  en: enPack as LanguagePack,
  fr: frPack as LanguagePack,
};

export function getLanguagePack(code: SupportedLanguageCode): LanguagePack {
  return LANGUAGE_PACKS[code];
}

export function getAllLanguagePacks(): LanguagePack[] {
  return Object.values(LANGUAGE_PACKS);
}
