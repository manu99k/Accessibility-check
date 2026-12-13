import type {
  AuditFinding,
  AuditReport,
  PairedParityCheckItem,
  PairedParityReport,
} from '../types/audit';
import { createFinding, resetFindingCounter } from './rules/helpers';

export interface ParsedPairInputs {
  enReport: AuditReport;
  frReport: AuditReport;
  enHeadingLevels: string[];
  frHeadingLevels: string[];
}

export function comparePairedEnFrReports(inputs: ParsedPairInputs): PairedParityReport {
  const { enReport, frReport, enHeadingLevels, frHeadingLevels } = inputs;
  const parityChecks: PairedParityCheckItem[] = [];
  const parityFindings: AuditFinding[] = [];

  resetFindingCounter();

  const makeParityFinding = (
    id: string,
    title: string,
    status: 'Pass' | 'Fail' | 'Needs Human Review',
    wcagSC: string[],
    evidence: string,
    whatsWrong: string,
    fix: string
  ): AuditFinding =>
    createFinding(
      {
        id,
        title,
        category: 'Forms',
        wcagSC,
        wcagLevel: 'AA',
        wcagPrinciple: 'Robust',
        wcagTechniques: ['PDF12', 'PDF18'],
        matterhornCheckpoint: '28-001',
        pdfuaClause: '7.18',
        en301549Clause: '10.4.1.2',
        section508Ref: 'E205.4',
        severity: status === 'Fail' ? 'Serious' : 'Moderate',
        appliesTo: ['static', 'dynamic'],
        mode: 'automated',
      },
      {
        status,
        confidence: status === 'Needs Human Review' ? 70 : 100,
        reviewReasonCode: status === 'Needs Human Review' ? 'SUBJECTIVE' : undefined,
        toolSuggestedVerdict: status,
        languagePackUsed: 'en+fr',
        detectedLanguage: 'BILINGUAL',
        hasLanguageMismatch: status === 'Fail',
        elementPath: '/PairedForms/EN-vs-FR',
        evidence,
        whatsWrong,
        whyUnsure:
          status === 'Needs Human Review'
            ? 'Structural metadata shows minor differences that should be checked to ensure neither version omits content.'
            : undefined,
        reviewQuestion:
          status === 'Needs Human Review'
            ? `Confirm whether EN and FR versions provide equivalent accessibility for: ${title}.`
            : undefined,
        userImpact:
          'French and English form users must receive identical functional accessibility, field parity, and structural navigation (translation quality is excluded).',
        howToFix: {
          acrobatPro: fix,
          word: fix,
          inDesign: fix,
        },
      }
    );

  // 1. Field count parity
  const enFieldCount = enReport.formFieldResults.length;
  const frFieldCount = frReport.formFieldResults.length;
  const fieldsMatch = enFieldCount === frFieldCount;
  parityChecks.push({
    id: 'parity-field-count',
    property: 'Form Field Count',
    enValue: `${enFieldCount} fields`,
    frValue: `${frFieldCount} fields`,
    status: fieldsMatch ? 'Match' : 'Mismatch',
    detail: fieldsMatch
      ? `Both EN and FR forms contain ${enFieldCount} AcroForm fields.`
      : `EN form has ${enFieldCount} fields, FR form has ${frFieldCount}.`,
  });
  if (!fieldsMatch) {
    parityFindings.push(
      makeParityFinding(
        'parity-field-count',
        'Paired Form Parity: Number of Form Fields Mismatch',
        'Fail',
        ['1.3.1', '4.1.2'],
        `EN fieldCount=${enFieldCount}, FR fieldCount=${frFieldCount}`,
        `EN form has ${enFieldCount} fields, FR form has ${frFieldCount}.`,
        'Verify both EN and FR PDFs expose the exact same set of interactive AcroForm fields.'
      )
    );
  }

  // 2. Field types & Tooltip / Required flag parity
  const minFields = Math.min(enFieldCount, frFieldCount);
  const typeMismatches: string[] = [];
  const missingTooltips: string[] = [];
  const requiredMismatches: string[] = [];

  for (let i = 0; i < minFields; i++) {
    const enF = enReport.formFieldResults[i];
    const frF = frReport.formFieldResults[i];

    if (enF.fieldType !== frF.fieldType) {
      typeMismatches.push(
        `#${i + 1}: EN "${enF.tu || enF.nearbyLabel || enF.name}" (${enF.fieldType}) vs FR "${frF.tu || frF.nearbyLabel || frF.name}" (${frF.fieldType})`
      );
    }

    if (Boolean(enF.tu.trim()) !== Boolean(frF.tu.trim())) {
      if (!frF.tu.trim()) {
        missingTooltips.push(
          `the FR field "${frF.nearbyLabel || frF.name}" is missing a tooltip while EN "${enF.tu || enF.name}" has one`
        );
      } else {
        missingTooltips.push(
          `the EN field "${enF.nearbyLabel || enF.name}" is missing a tooltip while FR "${frF.tu || frF.name}" has one`
        );
      }
    }

    if (enF.isRequired !== frF.isRequired) {
      requiredMismatches.push(
        `#${i + 1}: EN "${enF.nearbyLabel || enF.name}" (required=${enF.isRequired}) vs FR "${frF.nearbyLabel || frF.name}" (required=${frF.isRequired})`
      );
    }
  }

  parityChecks.push({
    id: 'parity-field-types',
    property: 'Field Types Order',
    enValue: enReport.formFieldResults.map((f) => f.fieldType).slice(0, 6).join(', ') || 'None',
    frValue: frReport.formFieldResults.map((f) => f.fieldType).slice(0, 6).join(', ') || 'None',
    status: typeMismatches.length === 0 ? 'Match' : 'Mismatch',
    detail:
      typeMismatches.length === 0
        ? 'Aligned across inspected field sequence.'
        : typeMismatches.slice(0, 3).join('; '),
  });
  if (typeMismatches.length > 0) {
    parityFindings.push(
      makeParityFinding(
        'parity-field-types',
        'Paired Form Parity: Field Types Mismatch',
        'Fail',
        ['1.3.1', '4.1.2'],
        typeMismatches.join(' | '),
        `Field control types differ between EN and FR versions: ${typeMismatches[0]}`,
        'Align widget control types (Text, CheckBox, RadioGroup, PushButton) between EN and FR forms.'
      )
    );
  }

  parityChecks.push({
    id: 'parity-tooltips',
    property: 'Tooltip (/TU) Parity',
    enValue: `${enReport.formFieldResults.filter((f) => f.tu.trim()).length}/${enFieldCount} present`,
    frValue: `${frReport.formFieldResults.filter((f) => f.tu.trim()).length}/${frFieldCount} present`,
    status: missingTooltips.length === 0 ? 'Match' : 'Mismatch',
    detail:
      missingTooltips.length === 0
        ? 'Tooltip coverage matches between EN and FR.'
        : missingTooltips.join('; '),
  });
  if (missingTooltips.length > 0) {
    parityFindings.push(
      makeParityFinding(
        'parity-tooltips',
        'Paired Form Parity: Tooltip Coverage Mismatch',
        'Fail',
        ['1.3.1', '3.3.2', '4.1.2'],
        missingTooltips.join(' | '),
        `EN form has ${enFieldCount} fields, FR form has ${frFieldCount}; ${missingTooltips[0]}.`,
        'Add missing /TU tooltips so both EN and FR fields provide equivalent accessible names.'
      )
    );
  }

  parityChecks.push({
    id: 'parity-required-flags',
    property: 'Required Flags (/Ff)',
    enValue: `${enReport.formFieldResults.filter((f) => f.isRequired).length} required`,
    frValue: `${frReport.formFieldResults.filter((f) => f.isRequired).length} required`,
    status: requiredMismatches.length === 0 ? 'Match' : 'Mismatch',
    detail:
      requiredMismatches.length === 0
        ? 'Programmatic required flags match.'
        : requiredMismatches.join('; '),
  });
  if (requiredMismatches.length > 0) {
    parityFindings.push(
      makeParityFinding(
        'parity-required-flags',
        'Paired Form Parity: Required Field Flags Mismatch',
        'Fail',
        ['3.3.2'],
        requiredMismatches.join(' | '),
        `Required flag mismatch between EN and FR: ${requiredMismatches[0]}`,
        'Ensure the Required (/Ff bit 2) flag and required text cues match on both versions.'
      )
    );
  }

  // 3. Tab order (/Tabs /S) parity
  const enTabPass = enReport.findings.some((f) => f.ruleId === 'doc-tab-order' && f.status === 'Pass');
  const frTabPass = frReport.findings.some((f) => f.ruleId === 'doc-tab-order' && f.status === 'Pass');
  const tabsMatch = enTabPass === frTabPass;
  parityChecks.push({
    id: 'parity-tab-order',
    property: 'Page Tab Order (/Tabs /S)',
    enValue: enTabPass ? 'All /Tabs /S' : 'Missing /Tabs /S',
    frValue: frTabPass ? 'All /Tabs /S' : 'Missing /Tabs /S',
    status: tabsMatch ? 'Match' : 'Mismatch',
    detail: tabsMatch ? 'Tab order setting matches across pair.' : `EN=${enTabPass}, FR=${frTabPass}`,
  });
  if (!tabsMatch) {
    parityFindings.push(
      makeParityFinding(
        'parity-tab-order',
        'Paired Form Parity: Page Tab Order (/Tabs /S) Mismatch',
        'Fail',
        ['2.4.3'],
        `EN /Tabs /S pass=${enTabPass}, FR /Tabs /S pass=${frTabPass}`,
        `Tab order setting differs: EN is ${enTabPass ? '/Tabs /S' : 'missing /Tabs /S'}, while FR is ${frTabPass ? '/Tabs /S' : 'missing /Tabs /S'}.`,
        'Set Page Properties > Tab Order > "Use Document Structure" on both EN and FR PDFs.'
      )
    );
  }

  // 4. Tag structure & headings parity
  const tagsMatch = enReport.profile.isTagged === frReport.profile.isTagged;
  const enTotalTags = enReport.pageSummaries.reduce((s, p) => s + p.tagCount, 0);
  const frTotalTags = frReport.pageSummaries.reduce((s, p) => s + p.tagCount, 0);
  parityChecks.push({
    id: 'parity-tag-structure',
    property: 'Tag Structure',
    enValue: `${enReport.profile.isTagged ? 'Tagged' : 'Untagged'} (${enTotalTags} tags)`,
    frValue: `${frReport.profile.isTagged ? 'Tagged' : 'Untagged'} (${frTotalTags} tags)`,
    status: tagsMatch ? 'Match' : 'Mismatch',
    detail: tagsMatch
      ? `Both forms are ${enReport.profile.isTagged ? 'tagged' : 'untagged'}.`
      : `EN tagged=${enReport.profile.isTagged} vs FR tagged=${frReport.profile.isTagged}`,
  });
  if (!tagsMatch) {
    parityFindings.push(
      makeParityFinding(
        'parity-tag-structure',
        'Paired Form Parity: Tagged PDF Structure Mismatch',
        'Fail',
        ['1.3.1', '4.1.2'],
        `EN isTagged=${enReport.profile.isTagged}, FR isTagged=${frReport.profile.isTagged}`,
        `One version is tagged while the other is untagged (EN=${enReport.profile.isTagged}, FR=${frReport.profile.isTagged}).`,
        'Export both EN and FR forms with Document Structure Tags enabled.'
      )
    );
  }

  const headingsMatch =
    enHeadingLevels.length === frHeadingLevels.length &&
    enHeadingLevels.every((h, idx) => h === frHeadingLevels[idx]);
  parityChecks.push({
    id: 'parity-headings',
    property: 'Heading Hierarchy',
    enValue: `${enHeadingLevels.length} headings (${enHeadingLevels.slice(0, 6).join(', ') || 'none'})`,
    frValue: `${frHeadingLevels.length} headings (${frHeadingLevels.slice(0, 6).join(', ') || 'none'})`,
    status: headingsMatch ? 'Match' : 'Mismatch',
    detail: headingsMatch
      ? 'Heading levels match identically.'
      : `EN headings (${enHeadingLevels.length}) differ from FR headings (${frHeadingLevels.length}).`,
  });
  if (!headingsMatch) {
    parityFindings.push(
      makeParityFinding(
        'parity-headings',
        'Paired Form Parity: Heading Hierarchy Mismatch',
        'Fail',
        ['1.3.1', '2.4.6'],
        `EN=[${enHeadingLevels.join(', ')}] vs FR=[${frHeadingLevels.join(', ')}]`,
        `Heading count/level sequence differs between EN (${enHeadingLevels.length} headings) and FR (${frHeadingLevels.length} headings).`,
        'Ensure parallel sections use identical H1–H6 heading levels in both versions.'
      )
    );
  }

  // 5. Bookmarks parity
  const bookmarksMatch = enReport.profile.outlineCount === frReport.profile.outlineCount;
  parityChecks.push({
    id: 'parity-bookmarks',
    property: 'Bookmarks (/Outlines)',
    enValue: `${enReport.profile.outlineCount} bookmarks`,
    frValue: `${frReport.profile.outlineCount} bookmarks`,
    status: bookmarksMatch ? 'Match' : 'Mismatch',
    detail: bookmarksMatch
      ? 'Bookmark counts match.'
      : `EN has ${enReport.profile.outlineCount} bookmark(s), FR has ${frReport.profile.outlineCount}.`,
  });
  if (!bookmarksMatch) {
    parityFindings.push(
      makeParityFinding(
        'parity-bookmarks',
        'Paired Form Parity: Bookmarks Count Mismatch',
        'Fail',
        ['2.4.5', '2.4.1'],
        `EN outlineCount=${enReport.profile.outlineCount}, FR outlineCount=${frReport.profile.outlineCount}`,
        `Bookmark count differs: EN has ${enReport.profile.outlineCount}, FR has ${frReport.profile.outlineCount}.`,
        'Generate bookmarks from structure headings in both EN and FR PDFs.'
      )
    );
  }

  // 6. Document title & /Lang parity
  const enTitleOk = Boolean((enReport.profile.xmpTitle || enReport.profile.title || '').trim()) && enReport.profile.displayDocTitle === true;
  const frTitleOk = Boolean((frReport.profile.xmpTitle || frReport.profile.title || '').trim()) && frReport.profile.displayDocTitle === true;
  const enLangIsEn = (enReport.profile.lang || '').toLowerCase().startsWith('en');
  const frLangIsFr = (frReport.profile.lang || '').toLowerCase().startsWith('fr');
  const titleLangOk = enTitleOk === frTitleOk && enLangIsEn && frLangIsFr;

  parityChecks.push({
    id: 'parity-title-lang',
    property: 'Title & /Lang Declaration',
    enValue: `/Lang=${enReport.profile.lang || 'missing'} · Title=${enTitleOk ? 'OK' : 'Incomplete'}`,
    frValue: `/Lang=${frReport.profile.lang || 'missing'} · Title=${frTitleOk ? 'OK' : 'Incomplete'}`,
    status: titleLangOk ? 'Match' : 'Mismatch',
    detail: titleLangOk
      ? 'EN declares English /Lang & Title; FR declares French /Lang & Title.'
      : `Check /Lang and Title: EN(/Lang=${enReport.profile.lang || 'none'}, TitleOK=${enTitleOk}) vs FR(/Lang=${frReport.profile.lang || 'none'}, TitleOK=${frTitleOk})`,
  });
  if (!titleLangOk) {
    parityFindings.push(
      makeParityFinding(
        'parity-title-lang',
        'Paired Form Parity: Document Title or /Lang Declaration Mismatch',
        'Fail',
        ['2.4.2', '3.1.1'],
        `EN(/Lang=${enReport.profile.lang}, DisplayDocTitle=${enReport.profile.displayDocTitle}) vs FR(/Lang=${frReport.profile.lang}, DisplayDocTitle=${frReport.profile.displayDocTitle})`,
        'Document title settings or /Lang metadata do not declare localized EN vs FR metadata consistently.',
        'Set /Lang="en" + English Document Title on EN PDF and /Lang="fr" + French Document Title on FR PDF with DisplayDocTitle=true.'
      )
    );
  }

  // 7. Alt text presence parity
  const enFigCount = enReport.pageSummaries.reduce((s, p) => s + p.figureCount, 0);
  const frFigCount = frReport.pageSummaries.reduce((s, p) => s + p.figureCount, 0);
  const enMissingAlt = enReport.findings.filter((f) => f.ruleId === 'struct-figures-alt' && f.status === 'Fail').length;
  const frMissingAlt = frReport.findings.filter((f) => f.ruleId === 'struct-figures-alt' && f.status === 'Fail').length;
  const altParityMatch = enFigCount === frFigCount && enMissingAlt === frMissingAlt;

  parityChecks.push({
    id: 'parity-alt-text',
    property: 'Figures & Alt Text Presence',
    enValue: `${enFigCount} figures (${enMissingAlt} missing/bad Alt)`,
    frValue: `${frFigCount} figures (${frMissingAlt} missing/bad Alt)`,
    status: altParityMatch ? 'Match' : 'Mismatch',
    detail: altParityMatch
      ? 'Figure count and Alt text presence match between EN and FR.'
      : `EN: ${enFigCount} figures (${enMissingAlt} errors) vs FR: ${frFigCount} figures (${frMissingAlt} errors).`,
  });
  if (!altParityMatch) {
    parityFindings.push(
      makeParityFinding(
        'parity-alt-text',
        'Paired Form Parity: Figures / Alt Text Presence Mismatch',
        'Fail',
        ['1.1.1'],
        `EN figures=${enFigCount} (errors=${enMissingAlt}), FR figures=${frFigCount} (errors=${frMissingAlt})`,
        `Figure/Alt text parity mismatch: EN has ${enFigCount} figures (${enMissingAlt} issues) while FR has ${frFigCount} figures (${frMissingAlt} issues).`,
        'Verify every non-decorative figure in both EN and FR PDFs carries localized Alt text.'
      )
    );
  }

  const mismatchCount = parityChecks.filter((c) => c.status === 'Mismatch').length;

  return {
    enFileName: enReport.profile.fileName,
    frFileName: frReport.profile.fileName,
    enReport,
    frReport,
    parityFindings,
    parityChecks,
    mismatchCount,
  };
}
