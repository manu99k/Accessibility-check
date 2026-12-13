import type { AuditFinding, AuditReport, FindingStatus } from '../types/audit';

export type AdobeCategoryId =
  | 'document'
  | 'reading-order'
  | 'alt-text'
  | 'headings'
  | 'tables'
  | 'lists'
  | 'page-content'
  | 'forms';

export type AdobeCheckStatus = 'Passed' | 'Failed' | 'Needs Manual Check' | 'Not Applicable';

export interface AdobeCheckRow {
  id: string;
  categoryId: AdobeCategoryId;
  checkLabel: string;
  status: AdobeCheckStatus;
  rawStatus: FindingStatus;
  pageNumber?: number;
  elementPath?: string;
  boundingBox?: AuditFinding['boundingBox'];
  whatIsWrong: string;
  whyItNeedsAccessibility: string;
  evidence: string;
  howToFix: string;
  finding: AuditFinding;
}

export interface AdobeCategorySummary {
  id: AdobeCategoryId;
  title: string;
  subtitle: string;
  passedCount: number;
  failedCount: number;
  manualCount: number;
  naCount: number;
  rows: AdobeCheckRow[];
}

export interface AdobeReportModel {
  categories: AdobeCategorySummary[];
  totals: {
    passed: number;
    failed: number;
    manual: number;
    na: number;
    total: number;
  };
}

export const ADOBE_CATEGORY_META: Array<{
  id: AdobeCategoryId;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'document',
    title: 'Document',
    subtitle: 'Tagged PDF, document title, primary language, bookmarks, and permissions',
  },
  {
    id: 'reading-order',
    title: 'Reading Order',
    subtitle: 'Top-to-bottom, left-to-right column & sidebar sequence with images in flow',
  },
  {
    id: 'alt-text',
    title: 'Alternate Text & Logos',
    subtitle: 'Logos on separate lines with Alt text; images described or referencing surrounding text',
  },
  {
    id: 'headings',
    title: 'Headings',
    subtitle: 'Logical H1 → H2 → H3 hierarchy, no skipped levels, and no conflicting same-line headings',
  },
  {
    id: 'tables',
    title: 'Tables',
    subtitle: 'Data tables with <TH> headers and scope; avoiding layout tables around logos or headings',
  },
  {
    id: 'lists',
    title: 'Lists',
    subtitle: 'Proper <L> / <LI> / <Lbl> / <LBody> list structure',
  },
  {
    id: 'page-content',
    title: 'Contrast, Readability & Page Content',
    subtitle: 'Color contrast (text & graphics), sensory cues, reading level, native keyboard flow, and links',
  },
  {
    id: 'forms',
    title: 'Forms & Interactive Controls',
    subtitle: 'Fillable field tooltips (/TU), button & link labels, required cues, and validation',
  },
];

const PLAIN_CHECK_TITLES: Record<string, string> = {
  'doc-tagged-pdf': 'Tagged PDF',
  'doc-title-display': 'Document Title & Window Title',
  'doc-language': 'Primary Language',
  'doc-language-parts': 'Language Changes Tagged',
  'doc-bookmarks': 'Bookmarks (Long Documents)',
  'doc-security-permissions': 'Accessibility Permission Flag',
  'doc-not-image-only': 'Image-Only PDF (Selectable Text)',
  'doc-fonts-unicode': 'Character Encoding (Unicode Fonts)',
  'doc-tab-order': 'Tab Order Matches Reading Structure',
  'struct-reading-order': 'Logical Reading Order Sequence',
  'struct-content-tagged': 'All Page Content Tagged or Marked as Artifact',
  'struct-rolemap-nesting': 'Valid Tag Structure & Nesting',
  'struct-headings': 'Appropriate Nesting (H1 → H2 → H3)',
  'struct-headings-same-line': 'Single Heading Level per Line (H1 → H2 Rule)',
  'struct-headings-multiple-h1': 'Single Main H1 Title per Page',
  'struct-headings-subjective': 'Visual Headings Tagged & Descriptive',
  'struct-figures-alt': 'Figures Alternate Text',
  'struct-figures-alt-meaning': 'Alt Text Meaning or Surrounding-Text Reference',
  'struct-logo-figure-not-in-table': 'Logos & Figures Outside Tables (Separate Line with Alt Text)',
  'struct-lists-tables': 'Tables & Lists Structure',
  'struct-links': 'Tagged Links & Descriptive Link Text',
  'qa-contrast-text-graphics': 'Color Contrast (Text 4.5:1 & Graphics/UI 3:1)',
  'qa-sensory-descriptors': 'Avoid Single Sensory Cues (Color, Shape, Size, Location)',
  'qa-keyboard-native-interference': 'Native Keyboard Navigation (No Script Interference)',
  'qa-reading-level': 'Reading Level Appropriate to Audience',
  'form-tu-and-struct': 'Tagged Form Fields & Tooltips (/TU)',
  'form-label-in-name': 'Accessible Name Matches Visible Label',
  'form-vague-names-and-buttons': 'Meaningful Field & Button Names',
  'form-required-indicators': 'Required Fields Indicated in Text',
  'form-radio-checkbox-groups': 'Radio & Checkbox Group Labels',
  'form-date-phone-postal-hints': 'Date, Phone & Postal Format Hints',
  'form-input-purpose-135': 'Personal Data Field Purpose',
  'form-js-validation-and-review': 'Form Validation & Error Messages',
  'form-review-confirm-334': 'Review Before Submitting',
  'form-unicode-accents': 'Accented Characters Encoded Cleanly',
  'form-tab-focus-order': 'Form Field Tab Focus Order',
  'xfa-dynamic-unsupported': 'Static vs Dynamic (XFA) Form Support',
  'manual-reflow-resize': 'Reflow & 200% Zoom Behavior',
  'manual-predictable-forms-errors': 'Clear Instructions & Error Suggestions',
  'manual-unsupported-features': 'Embedded Files / Multimedia Check',
};

export function toAdobeStatus(status: FindingStatus): AdobeCheckStatus {
  if (status === 'Pass') return 'Passed';
  if (status === 'Fail') return 'Failed';
  if (status === 'Needs Human Review') return 'Needs Manual Check';
  return 'Not Applicable';
}

function classifyFindingCategory(finding: AuditFinding): AdobeCategoryId | null {
  const { ruleId } = finding;

  // Omit strict PDF/UA-only XMP identifier & non-failing RoleMap noise from the everyday Adobe basic check
  if (ruleId === 'doc-pdfua-xmp') return null;
  if (ruleId === 'struct-rolemap-nesting' && finding.status === 'Pass') return null;
  if (ruleId === 'manual-unsupported-features' && finding.status === 'Not Applicable') return null;

  if (
    ruleId === 'doc-tagged-pdf' ||
    ruleId === 'doc-title-display' ||
    ruleId === 'doc-language' ||
    ruleId === 'doc-language-parts' ||
    ruleId === 'doc-bookmarks' ||
    ruleId === 'doc-security-permissions' ||
    ruleId === 'doc-not-image-only' ||
    ruleId === 'manual-unsupported-features'
  ) {
    return 'document';
  }

  if (ruleId === 'struct-reading-order' || ruleId === 'manual-reflow-resize') {
    return 'reading-order';
  }

  if (
    ruleId === 'struct-figures-alt' ||
    ruleId === 'struct-figures-alt-meaning' ||
    ruleId === 'struct-logo-figure-not-in-table'
  ) {
    return 'alt-text';
  }

  if (
    ruleId === 'struct-headings' ||
    ruleId === 'struct-headings-same-line' ||
    ruleId === 'struct-headings-multiple-h1' ||
    ruleId === 'struct-headings-subjective'
  ) {
    return 'headings';
  }

  if (ruleId === 'struct-lists-tables') {
    const path = finding.elementPath || '';
    const ev = (finding.evidence || '').toLowerCase();
    const wrong = (finding.whatsWrong || '').toLowerCase();
    const isListOnly =
      /\/L(\b|\[|\/)|\/LI(\b|\[|\/)/.test(path) ||
      (ev.includes('<l>') && !ev.includes('<table>')) ||
      wrong.includes('list element <l>') ||
      wrong.includes('list item <li>');
    if (isListOnly) return 'lists';
    return 'tables';
  }

  if (
    ruleId === 'qa-contrast-text-graphics' ||
    ruleId === 'qa-sensory-descriptors' ||
    ruleId === 'qa-keyboard-native-interference' ||
    ruleId === 'qa-reading-level' ||
    ruleId === 'struct-content-tagged' ||
    ruleId === 'doc-fonts-unicode' ||
    ruleId === 'doc-tab-order' ||
    ruleId === 'struct-links' ||
    ruleId === 'struct-rolemap-nesting'
  ) {
    return 'page-content';
  }

  if (
    ruleId.startsWith('form-') ||
    ruleId === 'xfa-dynamic-unsupported' ||
    ruleId === 'manual-predictable-forms-errors'
  ) {
    return 'forms';
  }

  // AI-assisted findings routed cleanly by title/SC
  if (finding.isAiAssisted) {
    const t = finding.ruleTitle.toLowerCase();
    if (t.includes('alt') || t.includes('figure')) return 'alt-text';
    if (t.includes('heading')) return 'headings';
    if (t.includes('form') || t.includes('label')) return 'forms';
    if (t.includes('contrast') || t.includes('reading order')) return 'document';
    return 'page-content';
  }

  return 'page-content';
}

function getPlainCheckLabel(finding: AuditFinding): string {
  if (finding.ruleId === 'struct-lists-tables') {
    const ev = (finding.evidence || '').toLowerCase();
    const wrong = (finding.whatsWrong || '').toLowerCase();
    if (wrong.includes('layout table')) return 'Layout Table Wrapping Logo / Figure';
    if (ev.includes('<th>') || wrong.includes('header cells') || wrong.includes('table')) {
      return 'Table Headers & Structure';
    }
    if (wrong.includes('list')) return 'List Tagging (<L> / <LI> / <LBody>)';
  }

  if (finding.ruleId === 'struct-headings') {
    if (finding.whatsWrong.toLowerCase().includes('skipped')) {
      return 'Heading Level Order (No Skipped Levels)';
    }
    if (finding.whatsWrong.toLowerCase().includes('h1')) {
      return 'Document Starts with H1 Heading';
    }
  }

  return PLAIN_CHECK_TITLES[finding.ruleId] || finding.ruleTitle;
}

function makeRow(categoryId: AdobeCategoryId, finding: AuditFinding): AdobeCheckRow {
  const status = toAdobeStatus(finding.status);
  const whatIsWrong =
    status === 'Passed'
      ? finding.whatsWrong || `${getPlainCheckLabel(finding)} passed.`
      : finding.whatsWrong;

  return {
    id: finding.id,
    categoryId,
    checkLabel: getPlainCheckLabel(finding),
    status,
    rawStatus: finding.status,
    pageNumber: finding.pageNumber,
    elementPath: finding.elementPath,
    boundingBox: finding.boundingBox,
    whatIsWrong,
    whyItNeedsAccessibility: finding.userImpact,
    evidence: finding.evidence,
    howToFix: finding.howToFix.acrobatPro,
    finding,
  };
}

export function buildAdobeReportModel(report: AuditReport): AdobeReportModel {
  const buckets = new Map<AdobeCategoryId, AdobeCheckRow[]>();
  for (const meta of ADOBE_CATEGORY_META) {
    buckets.set(meta.id, []);
  }

  const hasFormFields = report.profile.hasAcroForm || report.profile.isXFA;
  let addedCollapsedNoFormRow = false;

  // Track if Lists got an explicit row from struct-lists-tables
  let hasExplicitListRow = false;
  let listTableSummaryFinding: AuditFinding | null = null;

  for (const finding of report.findings) {
    const catId = classifyFindingCategory(finding);
    if (!catId) continue;

    // For non-form PDFs, collapse all N/A form rules into one tidy row
    if (catId === 'forms' && !hasFormFields && finding.status === 'Not Applicable') {
      if (!addedCollapsedNoFormRow) {
        addedCollapsedNoFormRow = true;
        buckets.get('forms')!.push({
          id: 'adobe-forms-na-summary',
          categoryId: 'forms',
          checkLabel: 'Interactive Form Fields',
          status: 'Not Applicable',
          rawStatus: 'Not Applicable',
          whatIsWrong: 'This PDF does not contain interactive AcroForm or XFA form fields.',
          whyItNeedsAccessibility:
            'When a PDF contains fillable fields, screen readers need tooltips (/TU) and clear labels to announce each input.',
          evidence: '0 interactive form fields detected.',
          howToFix: 'No action required unless you intend this document to be fillable online.',
          finding,
        });
      }
      continue;
    }

    if (finding.ruleId === 'struct-lists-tables') {
      const ev = (finding.evidence || '').toLowerCase();
      const isCombinedSummary =
        ev.includes('validated') ||
        ev.includes('0 <l> lists and 0 <table>') ||
        finding.whatsWrong.toLowerCase().includes('untagged pdf cannot represent');

      if (isCombinedSummary) {
        listTableSummaryFinding = finding;
      }
    }

    const row = makeRow(catId, finding);
    if (catId === 'lists') hasExplicitListRow = true;
    buckets.get(catId)!.push(row);
  }

  // Ensure Lists category always shows a clear status when combined with Tables
  if (!hasExplicitListRow && listTableSummaryFinding) {
    const f = listTableSummaryFinding;
    const isUntagged = f.status === 'Fail';
    const isZeroLists = (f.evidence || '').toLowerCase().includes('0 <l> lists');
    buckets.get('lists')!.push({
      id: `${f.id}-lists-mirror`,
      categoryId: 'lists',
      checkLabel: 'List Structure (<L> / <LI> / <LBody>)',
      status: toAdobeStatus(f.status),
      rawStatus: f.status,
      pageNumber: f.pageNumber,
      elementPath: f.elementPath,
      whatIsWrong: isUntagged
        ? 'Document is untagged, so bulleted or numbered lists are read as plain text.'
        : isZeroLists
          ? 'No <L> list tags exist in the tag tree—confirm no visual bullet lists are tagged as plain <P>.'
          : 'Tagged <L> lists use valid <LI> and <LBody> nesting.',
      whyItNeedsAccessibility:
        'Proper list tags let screen readers announce the total number of items and navigate cleanly item by item.',
      evidence: f.evidence,
      howToFix: f.howToFix.acrobatPro,
      finding: f,
    });
  }

  const statusOrder: Record<AdobeCheckStatus, number> = {
    Failed: 0,
    'Needs Manual Check': 1,
    Passed: 2,
    'Not Applicable': 3,
  };

  let totalPassed = 0;
  let totalFailed = 0;
  let totalManual = 0;
  let totalNa = 0;

  const categories: AdobeCategorySummary[] = ADOBE_CATEGORY_META.map((meta) => {
    const rows = (buckets.get(meta.id) || []).sort((a, b) => {
      const diff = statusOrder[a.status] - statusOrder[b.status];
      if (diff !== 0) return diff;
      return (a.pageNumber ?? 0) - (b.pageNumber ?? 0);
    });

    const passedCount = rows.filter((r) => r.status === 'Passed').length;
    const failedCount = rows.filter((r) => r.status === 'Failed').length;
    const manualCount = rows.filter((r) => r.status === 'Needs Manual Check').length;
    const naCount = rows.filter((r) => r.status === 'Not Applicable').length;

    totalPassed += passedCount;
    totalFailed += failedCount;
    totalManual += manualCount;
    totalNa += naCount;

    return {
      id: meta.id,
      title: meta.title,
      subtitle: meta.subtitle,
      passedCount,
      failedCount,
      manualCount,
      naCount,
      rows,
    };
  });

  return {
    categories,
    totals: {
      passed: totalPassed,
      failed: totalFailed,
      manual: totalManual,
      na: totalNa,
      total: totalPassed + totalFailed + totalManual + totalNa,
    },
  };
}
