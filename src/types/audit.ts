export type Severity = 'Critical' | 'Serious' | 'Moderate' | 'Minor';

export type FindingStatus =
  | 'Pass'
  | 'Fail'
  | 'Needs Human Review'
  | 'Not Applicable';

export type ReviewReasonCode =
  | 'AI_JUDGMENT'
  | 'LOW_CONFIDENCE'
  | 'SUBJECTIVE'
  | 'PARSER_UNCERTAIN'
  | 'CONFLICTING_SIGNALS'
  | 'NOT_AUTOMATABLE'
  | 'UNSUPPORTED';

export const REVIEW_REASON_LABELS: Record<ReviewReasonCode, string> = {
  AI_JUDGMENT: 'AI Judgment',
  LOW_CONFIDENCE: 'Low Confidence',
  SUBJECTIVE: 'Subjective Judgment',
  PARSER_UNCERTAIN: 'Parser Uncertain',
  CONFLICTING_SIGNALS: 'Conflicting Signals',
  NOT_AUTOMATABLE: 'Not Automatable',
  UNSUPPORTED: 'Unsupported Feature',
};

export type ReviewerDecision = 'Confirmed Pass' | 'Confirmed Fail' | 'Not Applicable';

export type VerificationSource = 'Automated result' | 'Human-verified result';

export type WcagPrinciple = 'Perceivable' | 'Operable' | 'Understandable' | 'Robust';

export type WcagLevel = 'A' | 'AA';

export type StandardId =
  | 'WCAG 2.1'
  | 'PDF/UA-1'
  | 'Matterhorn 1.1'
  | 'EN 301 549'
  | 'Section 508';

export type FormMode = 'static' | 'dynamic';

export type RuleMode = 'automated' | 'ai-assisted' | 'manual';

export type CoverageClassification =
  | 'Fully automated'
  | 'Partly automated + review'
  | 'Manual only';

export interface BoundingBox {
  /** Normalized 0-100 percentage from left edge of page */
  xPct: number;
  /** Normalized 0-100 percentage from top edge of page */
  yPct: number;
  /** Normalized 0-100 percentage width */
  wPct: number;
  /** Normalized 0-100 percentage height */
  hPct: number;
  /** Raw PDF coordinates [x1, y1, x2, y2] in points when available */
  pdfRect?: [number, number, number, number];
}

export interface RemediationGuidance {
  acrobatPro: string;
  word: string;
  inDesign: string;
}

export interface AiFindingMetadata {
  label: 'AI-assisted, verify';
  verdict: 'Needs Human Review' | 'Flagged suggestion';
  confidence: 'High' | 'Medium' | 'Low';
  confidenceScore: number;
  reasoning: string;
}

export interface AuditFinding {
  id: string;
  ruleId: string;
  ruleTitle: string;
  category: 'Document' | 'Structure' | 'Forms' | 'Manual Checklist' | 'AI-Assisted';
  wcagSC: string[];
  wcagLevel: WcagLevel;
  wcagPrinciple: WcagPrinciple;
  wcagTechniques: string[];
  matterhornCheckpoint: string;
  pdfuaClause: string;
  en301549Clause: string;
  section508Ref: string;
  severity: Severity;
  status: FindingStatus;
  pageNumber?: number;
  elementPath?: string;
  boundingBox?: BoundingBox;
  evidence: string;
  whatsWrong: string;
  userImpact: string;
  howToFix: RemediationGuidance;

  /** Confidence & Human Review metadata */
  confidence: number;
  needsHumanReview: boolean;
  reviewReasonCode?: ReviewReasonCode;
  whyUnsure?: string;
  reviewQuestion?: string;
  reviewChecklist?: string[];
  toolSuggestedVerdict: FindingStatus;
  verificationSource: VerificationSource;

  /** Reviewer session decision */
  reviewerDecision?: ReviewerDecision;
  reviewerNote?: string;
  reviewedAt?: string;

  /** Optional Language-aware audit metadata */
  languagePackUsed?: 'en' | 'fr' | 'en+fr';
  detectedLanguage?: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
  hasLanguageMismatch?: boolean;

  /** Optional AI metadata */
  isAiAssisted?: boolean;
  aiMeta?: AiFindingMetadata;
}

export interface DocumentProfile {
  fileName: string;
  fileSizeBytes: number;
  pdfVersion: string;
  pageCount: number;
  isTagged: boolean;
  hasMarkInfo: boolean;
  markInfoMarked: boolean | null;
  markInfoSuspects: boolean | null;
  hasStructTreeRoot: boolean;
  isScannedOrImageOnly: boolean;
  scannedPageNumbers: number[];
  hasAcroForm: boolean;
  acroFormFieldCount: number;
  isXFA: boolean;
  xfaEntryType?: string;
  hasEmbeddedFiles: boolean;
  embeddedFileNames: string[];
  multimediaAnnotationCount: number;
  isEncrypted: boolean;
  permissionsAllowAccessibility: boolean | null;
  title: string | null;
  xmpTitle: string | null;
  displayDocTitle: boolean | null;
  lang: string | null;
  detectedLanguage: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
  languagePackUsed: 'en' | 'fr' | 'en+fr';
  documentJsActionCount: number;
  hasPdfUaIdentifier: boolean;
  pdfUaPart: string | null;
  hasOutlines: boolean;
  outlineCount: number;
  producer: string | null;
  creator: string | null;
  auditMode: 'static' | 'dynamic-xfa-limited';
}

export interface ExtractedJsAction {
  trigger: string;
  script: string;
  alerts: string[];
  fieldName?: string;
  pageNumber?: number;
}

export interface ReadingOrderItem {
  index: number;
  pageNumber: number;
  role: string;
  snippet: string;
  path: string;
  bbox?: BoundingBox;
  hasOrderWarning?: boolean;
  warningReason?: string;
}

export interface LowContrastTextSample {
  pageNumber: number;
  colorHex: string;
  ratioAgainstWhite: number;
  snippet: string;
  bbox: BoundingBox;
}

export interface ExtractedTextRun {
  str: string;
  bbox: BoundingBox;
  fontName: string;
  isBold?: boolean;
  fillColorHex?: string;
  mcid: string | null;
  inArtifact: boolean;
  hasReplacementChar: boolean;
}

export interface ExtractedStructNode {
  role: string;
  rawRole?: string;
  pageNumber?: number;
  alt?: string;
  actualText?: string;
  lang?: string;
  structId?: string;
  scope?: 'Row' | 'Column' | 'Both';
  rowSpan?: number;
  colSpan?: number;
  headers?: string[];
  mcids: string[];
  objrIds: string[];
  path: string;
  childrenCount: number;
  children: ExtractedStructNode[];
}

export interface ExtractedLinkInfo {
  pageNumber: number;
  id: string;
  url: string;
  contents: string;
  text: string;
  bbox: BoundingBox;
  inStructTree: boolean;
  structPath?: string;
}

export interface ExtractedFigureInfo {
  pageNumber: number;
  structPath: string;
  alt: string;
  actualText: string;
  hasMcid: boolean;
  bbox?: BoundingBox;
}

export interface ExtractedFormField {
  pageNumber: number;
  annotId: string;
  name: string;
  tu: string;
  fieldType: string;
  isPushButton: boolean;
  isRadio: boolean;
  isCheckBox: boolean;
  isRequired: boolean;
  isReadOnly: boolean;
  buttonCaption: string;
  options: string[];
  bbox: BoundingBox;
  inStructTreeAsForm: boolean;
  structPath?: string;
  nearbyLabel: string;
  tabIndexInAnnots: number;
  detectedLanguage: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
  labelLanguage: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
  tooltipLanguage: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
  hasLanguageMismatch: boolean;
  languageMismatchDetail?: string;
  jsActions: ExtractedJsAction[];
}

export interface ExtractedFontInfo {
  pageNumber: number;
  name: string;
  baseFont: string;
  subtype: string;
  isEmbedded: boolean;
  hasToUnicode: boolean;
  encoding: string | null;
  isStandard14: boolean;
}

export interface PageAuditData {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  rotation: number;
  tabsEntry: string | null;
  detectedLanguage: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
  textRuns: ExtractedTextRun[];
  fullText: string;
  totalTextChars: number;
  untaggedTextChars: number;
  artifactTextChars: number;
  imageCount: number;
  untaggedImageCount: number;
  hasLargeFullPageImage: boolean;
  annotationCount: number;
  multimediaAnnots: Array<{ subtype: string; bbox: BoundingBox }>;
  links: ExtractedLinkInfo[];
  formFields: ExtractedFormField[];
  fonts: ExtractedFontInfo[];
  structTreeRoot: ExtractedStructNode | null;
  structRoleSequence: string[];
  figures: ExtractedFigureInfo[];
  readingOrderItems: ReadingOrderItem[];
  lowContrastSamples: LowContrastTextSample[];
}

export interface RawCatalogInspect {
  roleMap: Record<string, string>;
  hasCircularRoleMap: boolean;
  invalidRoleMapTargets: Array<{ customRole: string; mappedRole: string }>;
  rawFigures: Array<{ pageNumber?: number; alt: string; actualText: string; path: string }>;
  rawLangNodesCount: number;
  rawFormStructNodesCount: number;
}

export interface AuditContext {
  profile: DocumentProfile;
  pages: PageAuditData[];
  catalogInspect: RawCatalogInspect;
  outlineTitles: string[];
  documentJsActions: ExtractedJsAction[];
  headingHierarchySummary: {
    levels: string[];
    totalCount: number;
  };
}

export interface AuditRule {
  id: string;
  title: string;
  category: 'Document' | 'Structure' | 'Forms' | 'Manual Checklist' | 'AI-Assisted';
  wcagSC: string[];
  wcagLevel: WcagLevel;
  wcagPrinciple: WcagPrinciple;
  wcagTechniques: string[];
  matterhornCheckpoint: string;
  pdfuaClause: string;
  en301549Clause: string;
  section508Ref: string;
  severity: Severity;
  appliesTo: FormMode[];
  mode: RuleMode;
  run: (context: AuditContext) => Promise<AuditFinding[]> | AuditFinding[];
}

export interface WcagCriterionSummary {
  sc: string;
  title: string;
  level: WcagLevel;
  principle: WcagPrinciple;
  en301549: string;
  section508: string;
  automationMode: RuleMode;
  coverageClassification: CoverageClassification;
  status: FindingStatus;
  verificationSource: VerificationSource;
  failCount: number;
  reviewCount: number;
  passCount: number;
  naCount: number;
  ruleIds: string[];
}

export interface MatterhornCoverageItem {
  checkpoint: string;
  title: string;
  pdfuaClause: string;
  wcagSC: string[];
  automationMode: RuleMode;
  coverageClassification: CoverageClassification;
  status: FindingStatus;
}

export interface AuditSummary {
  overallStatus: string;
  hasUnresolvedReviews: boolean;
  bySeverity: Record<Severity, number>;
  byStatus: Record<FindingStatus, number>;
  automatedPassCount: number;
  automatedFailCount: number;
  humanConfirmedPassCount: number;
  humanConfirmedFailCount: number;
  humanConfirmedNaCount: number;
  totalReviewItems: number;
  unresolvedReviewCount: number;
  resolvedReviewCount: number;
  totalFindings: number;
  totalActionableIssues: number;
}

export interface AuditProgress {
  phase: 'profiling' | 'document' | 'pages' | 'structure' | 'forms' | 'manual' | 'ai' | 'compiling';
  label: string;
  percent: number;
  currentPage?: number;
  totalPages?: number;
}

export interface AuditReport {
  id: string;
  auditedAt: string;
  durationMs: number;
  confidenceThreshold: number;
  aiChecksEnabled: boolean;
  aiPagesAnalyzed: number[];
  profile: DocumentProfile;
  findings: AuditFinding[];
  summary: AuditSummary;
  wcagMatrix: WcagCriterionSummary[];
  matterhornCoverage: MatterhornCoverageItem[];
  formFieldResults: Array<{
    pageNumber: number;
    annotId: string;
    name: string;
    tu: string;
    nearbyLabel: string;
    fieldType: string;
    isRequired: boolean;
    inStructTreeAsForm: boolean;
    detectedLanguage: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
    tooltipLanguage: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
    hasLanguageMismatch: boolean;
    jsAlertCount: number;
  }>;
  pageSummaries: Array<{
    pageNumber: number;
    widthPt: number;
    heightPt: number;
    detectedLanguage: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
    textSample: string;
    tagCount: number;
    formFieldCount: number;
    linkCount: number;
    figureCount: number;
    issueCount: number;
  }>;
  readingOrderByPage?: Record<number, ReadingOrderItem[]>;
}

export interface PairedParityCheckItem {
  id: string;
  property: string;
  enValue: string;
  frValue: string;
  status: 'Match' | 'Mismatch' | 'Review';
  detail: string;
}

export interface PairedParityReport {
  enFileName: string;
  frFileName: string;
  enReport: AuditReport;
  frReport: AuditReport;
  parityFindings: AuditFinding[];
  parityChecks: PairedParityCheckItem[];
  mismatchCount: number;
}
