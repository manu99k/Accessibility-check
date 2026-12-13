import type {
  AuditFinding,
  AuditRule,
  BoundingBox,
  ExtractedStructNode,
  FindingStatus,
  RemediationGuidance,
  ReviewReasonCode,
  Severity,
} from '../../types/audit';

let findingCounter = 0;

export function resetFindingCounter(): void {
  findingCounter = 0;
}

export function createFinding(
  rule: Omit<AuditRule, 'run'>,
  params: {
    status: FindingStatus;
    severity?: Severity;
    pageNumber?: number;
    elementPath?: string;
    boundingBox?: BoundingBox;
    evidence: string;
    whatsWrong: string;
    userImpact: string;
    howToFix: RemediationGuidance;
    confidence?: number;
    reviewReasonCode?: ReviewReasonCode;
    whyUnsure?: string;
    reviewQuestion?: string;
    reviewChecklist?: string[];
    toolSuggestedVerdict?: FindingStatus;
    languagePackUsed?: 'en' | 'fr' | 'en+fr';
    detectedLanguage?: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
    hasLanguageMismatch?: boolean;
  }
): AuditFinding {
  findingCounter += 1;
  const needsHumanReview = params.status === 'Needs Human Review';
  const confidence =
    params.confidence ?? (params.status === 'Pass' || params.status === 'Fail' || params.status === 'Not Applicable' ? 100 : 60);

  return {
    id: `${rule.id}-${String(findingCounter).padStart(4, '0')}`,
    ruleId: rule.id,
    ruleTitle: rule.title,
    category: rule.category,
    wcagSC: rule.wcagSC,
    wcagLevel: rule.wcagLevel,
    wcagPrinciple: rule.wcagPrinciple,
    wcagTechniques: rule.wcagTechniques,
    matterhornCheckpoint: rule.matterhornCheckpoint,
    pdfuaClause: rule.pdfuaClause,
    en301549Clause: rule.en301549Clause,
    section508Ref: rule.section508Ref,
    severity: params.severity ?? rule.severity,
    status: params.status,
    pageNumber: params.pageNumber,
    elementPath: params.elementPath,
    boundingBox: params.boundingBox,
    evidence: params.evidence,
    whatsWrong: params.whatsWrong,
    userImpact: params.userImpact,
    howToFix: params.howToFix,
    confidence,
    needsHumanReview,
    reviewReasonCode: needsHumanReview ? params.reviewReasonCode ?? 'SUBJECTIVE' : undefined,
    whyUnsure: params.whyUnsure,
    reviewQuestion: params.reviewQuestion,
    reviewChecklist: params.reviewChecklist,
    toolSuggestedVerdict: params.toolSuggestedVerdict ?? params.status,
    verificationSource: 'Automated result',
    languagePackUsed: params.languagePackUsed,
    detectedLanguage: params.detectedLanguage,
    hasLanguageMismatch: params.hasLanguageMismatch,
  };
}

/**
 * Validates BCP 47 primary language tags (e.g. "en", "en-US", "fr-CA", "zh-Hans", "de-DE").
 */
export function isValidBcp47Lang(lang: string | null | undefined): boolean {
  if (!lang) return false;
  const trimmed = lang.trim();
  if (!trimmed) return false;
  return /^[a-zA-Z]{2,3}(-[a-zA-Z]{4})?(-([a-zA-Z]{2}|\d{3}))?(-[a-zA-Z0-9]{5,8})*$/.test(
    trimmed
  );
}

/**
 * Standard PDF 1.7 / ISO 32000-1 & PDF/UA-1 structure element types.
 */
export const STANDARD_PDF_STRUCTURE_ROLES = new Set([
  'Root',
  'Document',
  'Part',
  'Art',
  'Sect',
  'Div',
  'BlockQuote',
  'Caption',
  'TOC',
  'TOCI',
  'Index',
  'NonStruct',
  'Private',
  'P',
  'H',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'L',
  'LI',
  'Lbl',
  'LBody',
  'Table',
  'TR',
  'TH',
  'TD',
  'THead',
  'TBody',
  'TFoot',
  'Span',
  'Quote',
  'Note',
  'Reference',
  'BibEntry',
  'Code',
  'Link',
  'Annot',
  'Ruby',
  'RB',
  'RT',
  'RP',
  'Warichu',
  'WT',
  'WP',
  'Figure',
  'Formula',
  'Form',
  'Artifact',
  'DocumentFragment',
  'Title',
  'FENote',
  'Sub',
  'Em',
  'Strong',
  'Aside',
]);

export function flattenStructNodes(
  node: ExtractedStructNode | null | undefined,
  out: ExtractedStructNode[] = []
): ExtractedStructNode[] {
  if (!node) return out;
  out.push(node);
  for (const child of node.children) {
    flattenStructNodes(child, out);
  }
  return out;
}

export function mergeBoundingBoxes(boxes: BoundingBox[]): BoundingBox | undefined {
  if (!boxes.length) return undefined;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.xPct);
    minY = Math.min(minY, b.yPct);
    maxX = Math.max(maxX, b.xPct + b.wPct);
    maxY = Math.max(maxY, b.yPct + b.hPct);
  }
  return {
    xPct: Math.max(0, Math.min(100, minX)),
    yPct: Math.max(0, Math.min(100, minY)),
    wPct: Math.max(0.5, Math.min(100, maxX - minX)),
    hPct: Math.max(0.5, Math.min(100, maxY - minY)),
  };
}
