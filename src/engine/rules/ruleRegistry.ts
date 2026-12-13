import {
  MATTERHORN_CHECKPOINTS_CATALOG,
  WCAG_21_AA_CATALOG,
} from '../../standards/wcag21Catalog';
import type {
  AuditContext,
  AuditFinding,
  AuditProgress,
  AuditReport,
  AuditRule,
  AuditSummary,
  FindingStatus,
  MatterhornCoverageItem,
  ReviewerDecision,
  Severity,
  WcagCriterionSummary,
} from '../../types/audit';
import { documentRules } from './documentRules';
import { formRules } from './formRules';
import { createFinding, resetFindingCounter } from './helpers';
import { manualChecklistRules } from './manualChecklistRules';
import { qaContentRules } from './qaContentRules';
import { structureRules } from './structureRules';

/**
 * Plugin Registry: Add new deterministic rules, manual checklists, or dynamic XFA rules here
 * without refactoring the runner or UI.
 */
export const REGISTERED_RULES: AuditRule[] = [
  ...documentRules,
  ...structureRules,
  ...formRules,
  ...qaContentRules,
  ...manualChecklistRules,
];

export interface ReviewerDecisionEntry {
  decision: ReviewerDecision;
  note?: string;
  reviewedAt: string;
}

function computeWorstStatus(statuses: FindingStatus[]): FindingStatus {
  if (statuses.includes('Fail')) return 'Fail';
  if (statuses.includes('Needs Human Review')) return 'Needs Human Review';
  if (statuses.includes('Pass')) return 'Pass';
  if (statuses.includes('Not Applicable')) return 'Not Applicable';
  return 'Needs Human Review';
}

/**
 * Applies confidence threshold gating (LOW_CONFIDENCE) and human reviewer decisions
 * (Confirmed Pass / Confirmed Fail / Not Applicable) cleanly without mutating base findings.
 */
export function applyThresholdAndDecisions(
  baseFindings: AuditFinding[],
  confidenceThreshold: number,
  reviewerDecisions: Record<string, ReviewerDecisionEntry>
): AuditFinding[] {
  return baseFindings.map((f) => {
    let working: AuditFinding = { ...f };

    // Apply confidence threshold to automated Pass/Fail checks if confidence < threshold
    if (
      (working.status === 'Pass' || working.status === 'Fail') &&
      working.confidence < confidenceThreshold
    ) {
      working = {
        ...working,
        status: 'Needs Human Review',
        needsHumanReview: true,
        reviewReasonCode: 'LOW_CONFIDENCE',
        toolSuggestedVerdict: working.status,
        whyUnsure:
          working.whyUnsure ||
          `Tool confidence (${working.confidence}%) is below your configured ${confidenceThreshold}% threshold.`,
        reviewQuestion:
          working.reviewQuestion ||
          `Tool suggests "${working.status}" at ${working.confidence}% confidence. Confirm whether this passes or fails.`,
        reviewChecklist: working.reviewChecklist || [
          'Inspect the extracted evidence and highlighted page region.',
          'Confirm Pass, Confirm Fail, or mark Not Applicable.',
        ],
      };
    }

    // Apply human reviewer decision if present
    const decisionEntry = reviewerDecisions[working.id];
    if (decisionEntry) {
      const mappedStatus: FindingStatus =
        decisionEntry.decision === 'Confirmed Pass'
          ? 'Pass'
          : decisionEntry.decision === 'Confirmed Fail'
            ? 'Fail'
            : 'Not Applicable';

      working = {
        ...working,
        status: mappedStatus,
        needsHumanReview: false,
        reviewerDecision: decisionEntry.decision,
        reviewerNote: decisionEntry.note,
        reviewedAt: decisionEntry.reviewedAt,
        verificationSource: 'Human-verified result',
      };
    } else {
      working = {
        ...working,
        needsHumanReview: working.status === 'Needs Human Review',
        verificationSource: 'Automated result',
      };
    }

    return working;
  });
}

export function buildReportMetrics(
  profile: AuditContext['profile'],
  baseFindings: AuditFinding[],
  pagesCounted: AuditReport['pageSummaries'],
  durationMs: number,
  aiChecksEnabled: boolean,
  aiPagesAnalyzed: number[],
  confidenceThreshold = 85,
  reviewerDecisions: Record<string, ReviewerDecisionEntry> = {},
  formFieldResults: AuditReport['formFieldResults'] = [],
  readingOrderByPage: AuditReport['readingOrderByPage'] = {}
): AuditReport {
  const findings = applyThresholdAndDecisions(baseFindings, confidenceThreshold, reviewerDecisions);

  const bySeverity: Record<Severity, number> = {
    Critical: 0,
    Serious: 0,
    Moderate: 0,
    Minor: 0,
  };
  const byStatus: Record<FindingStatus, number> = {
    Pass: 0,
    Fail: 0,
    'Needs Human Review': 0,
    'Not Applicable': 0,
  };

  let automatedPassCount = 0;
  let automatedFailCount = 0;
  let humanConfirmedPassCount = 0;
  let humanConfirmedFailCount = 0;
  let humanConfirmedNaCount = 0;

  for (const f of findings) {
    byStatus[f.status] += 1;
    if (f.status === 'Fail' || f.status === 'Needs Human Review') {
      bySeverity[f.severity] += 1;
    }

    if (f.verificationSource === 'Human-verified result') {
      if (f.status === 'Pass') humanConfirmedPassCount += 1;
      else if (f.status === 'Fail') humanConfirmedFailCount += 1;
      else if (f.status === 'Not Applicable') humanConfirmedNaCount += 1;
    } else {
      if (f.status === 'Pass') automatedPassCount += 1;
      else if (f.status === 'Fail') automatedFailCount += 1;
    }
  }

  const resolvedReviewCount = findings.filter((f) => Boolean(f.reviewerDecision)).length;
  const unresolvedReviewCount = byStatus['Needs Human Review'];
  const totalReviewItems = resolvedReviewCount + unresolvedReviewCount;

  // Overall status rule: NEVER display "Compliant" or "Passed" while any review item is unresolved.
  let overallStatus: string;
  const totalFailCount = byStatus.Fail;
  if (profile.isXFA && totalFailCount === 0 && unresolvedReviewCount > 0) {
    overallStatus = `Limited XFA audit, pending human review (${unresolvedReviewCount} items)`;
  } else if (totalFailCount > 0 && unresolvedReviewCount > 0) {
    overallStatus = `Automated failures detected (${totalFailCount} failed), pending human review (${unresolvedReviewCount} items)`;
  } else if (totalFailCount > 0 && unresolvedReviewCount === 0) {
    overallStatus = `Non-Conformant: ${totalFailCount} failure(s) detected (all review items resolved)`;
  } else if (unresolvedReviewCount > 0) {
    overallStatus = `Automated checks passed, pending human review (${unresolvedReviewCount} items)`;
  } else {
    overallStatus = 'Human-verified: All audited items resolved with 0 failures';
  }

  const wcagMatrix: WcagCriterionSummary[] = WCAG_21_AA_CATALOG.map((meta) => {
    const matching = findings.filter((f) => f.wcagSC.includes(meta.sc));
    const failCount = matching.filter((f) => f.status === 'Fail').length;
    const reviewCount = matching.filter((f) => f.status === 'Needs Human Review').length;
    const passCount = matching.filter((f) => f.status === 'Pass').length;
    const naCount = matching.filter((f) => f.status === 'Not Applicable').length;

    const status: FindingStatus =
      matching.length === 0 ? 'Needs Human Review' : computeWorstStatus(matching.map((m) => m.status));

    const hasHumanVerified = matching.some((m) => m.verificationSource === 'Human-verified result');

    return {
      sc: meta.sc,
      title: meta.title,
      level: meta.level,
      principle: meta.principle,
      en301549: meta.en301549,
      section508: meta.section508,
      automationMode: meta.automationMode,
      coverageClassification: meta.coverageClassification,
      status,
      verificationSource: hasHumanVerified ? 'Human-verified result' : 'Automated result',
      failCount,
      reviewCount,
      passCount,
      naCount,
      ruleIds: Array.from(new Set(matching.map((m) => m.ruleId))),
    };
  });

  const matterhornCoverage: MatterhornCoverageItem[] = MATTERHORN_CHECKPOINTS_CATALOG.map((cp) => {
    const matching = findings.filter(
      (f) => f.matterhornCheckpoint === cp.checkpoint || f.wcagSC.some((sc) => cp.wcagSC.includes(sc))
    );
    return {
      checkpoint: cp.checkpoint,
      title: cp.title,
      pdfuaClause: cp.pdfuaClause,
      wcagSC: cp.wcagSC,
      automationMode: cp.automationMode,
      coverageClassification: cp.coverageClassification,
      status: matching.length > 0 ? computeWorstStatus(matching.map((m) => m.status)) : 'Needs Human Review',
    };
  });

  const pageSummaries = pagesCounted.map((ps) => {
    const pageFindings = findings.filter(
      (f) => f.pageNumber === ps.pageNumber && (f.status === 'Fail' || f.status === 'Needs Human Review')
    );
    return {
      ...ps,
      issueCount: pageFindings.length,
    };
  });

  return {
    id: `audit-${profile.fileName}-${profile.fileSizeBytes}`,
    auditedAt: new Date().toISOString(),
    durationMs,
    confidenceThreshold,
    aiChecksEnabled,
    aiPagesAnalyzed,
    profile,
    findings,
    summary: {
      overallStatus,
      hasUnresolvedReviews: unresolvedReviewCount > 0,
      bySeverity,
      byStatus,
      automatedPassCount,
      automatedFailCount,
      humanConfirmedPassCount,
      humanConfirmedFailCount,
      humanConfirmedNaCount,
      totalReviewItems,
      unresolvedReviewCount,
      resolvedReviewCount,
      totalFindings: findings.length,
      totalActionableIssues: byStatus.Fail + byStatus['Needs Human Review'],
    },
    wcagMatrix,
    matterhornCoverage,
    formFieldResults,
    pageSummaries,
    readingOrderByPage,
  };
}

export async function runDeterministicAuditEngine(
  context: AuditContext,
  onProgress?: (progress: AuditProgress) => void
): Promise<AuditFinding[]> {
  resetFindingCounter();
  const mode = context.profile.isXFA ? 'dynamic' : 'static';
  const applicableRules = REGISTERED_RULES.filter((r) => r.appliesTo.includes(mode));
  const skippedRules = REGISTERED_RULES.filter((r) => !r.appliesTo.includes(mode));

  const findings: AuditFinding[] = [];

  for (let i = 0; i < applicableRules.length; i++) {
    const rule = applicableRules[i];
    const phase =
      rule.category === 'Document'
        ? 'document'
        : rule.category === 'Structure'
          ? 'structure'
          : rule.category === 'Forms'
            ? 'forms'
            : 'manual';
    const basePct = 65 + Math.round(((i + 1) / applicableRules.length) * 25);
    onProgress?.({
      phase,
      label: `Running ${rule.category.toLowerCase()} rule: ${rule.title}`,
      percent: basePct,
    });

    try {
      const ruleFindings = await rule.run(context);
      for (const rf of ruleFindings) {
        findings.push({
          ...rf,
          languagePackUsed: rf.languagePackUsed ?? context.profile.languagePackUsed,
          detectedLanguage: rf.detectedLanguage ?? context.profile.detectedLanguage,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected parser error';
      findings.push(
        createFinding(rule, {
          status: 'Needs Human Review',
          confidence: 0,
          reviewReasonCode: 'PARSER_UNCERTAIN',
          toolSuggestedVerdict: 'Needs Human Review',
          languagePackUsed: context.profile.languagePackUsed,
          detectedLanguage: context.profile.detectedLanguage,
          evidence: `Rule execution error: ${msg}`,
          whatsWrong: 'Parser could not reliably extract the required PDF structures for this rule.',
          whyUnsure: `Rule engine encountered an unexpected PDF object structure (${msg}).`,
          reviewQuestion: `Manually inspect "${rule.title}" in Adobe Acrobat Pro.`,
          reviewChecklist: ['Open Accessibility > Full Check in Adobe Acrobat Pro and verify this rule manually.'],
          userImpact: 'Manual verification is required because automated extraction encountered an unexpected PDF structure.',
          howToFix: {
            acrobatPro: 'Inspect this requirement manually in Acrobat Pro Accessibility Full Check.',
            word: 'Verify source document structure and re-export.',
            inDesign: 'Verify export settings and inspect in Acrobat Pro.',
          },
        })
      );
    }
  }

  if (context.profile.isXFA && skippedRules.length > 0) {
    findings.push(
      createFinding(
        {
          id: 'xfa-dynamic-unsupported',
          title: 'Dynamic XFA Form Detected — Structure & AcroForm Rules Skipped',
          category: 'Forms',
          wcagSC: ['1.3.1', '4.1.2'],
          wcagLevel: 'A',
          wcagPrinciple: 'Robust',
          wcagTechniques: ['PDF12'],
          matterhornCheckpoint: '28-001',
          pdfuaClause: '7.18',
          en301549Clause: '10.4.1.2',
          section508Ref: 'E205.4 / 4.1.2',
          severity: 'Serious',
          appliesTo: ['dynamic'],
          mode: 'automated',
        },
        {
          status: 'Needs Human Review',
          confidence: 0,
          reviewReasonCode: 'UNSUPPORTED',
          toolSuggestedVerdict: 'Needs Human Review',
          elementPath: '/AcroForm/XFA',
          evidence: `Dynamic XFA entry detected (${context.profile.xfaEntryType || 'XFA stream'}). Skipped ${skippedRules.length} static-only rules.`,
          whatsWrong:
            'Dynamic form: not supported yet. Only generic document-level checks ran; XFA XML templates cannot be audited with static AcroForm/StructTree rules.',
          whyUnsure: 'Dynamic XFA templates build UI controls dynamically via XML/JavaScript at runtime.',
          reviewQuestion: 'Test the dynamic XFA form manually with NVDA/JAWS in Adobe Reader or convert to static AcroForm/HTML.',
          reviewChecklist: [
            'Open in Adobe Reader with a screen reader and test every field label, tab order, and validation error.',
            'Verify whether the form can be converted to static AcroForm or accessible HTML.',
          ],
          userImpact:
            'Dynamic XFA forms frequently fail in non-Adobe viewers and screen readers unless converted to static PDF/UA AcroForms or HTML.',
          howToFix: {
            acrobatPro: 'Convert dynamic XFA to a static AcroForm or PDF/UA document in AEM Forms Designer before tagging.',
            word: 'Recreate the form as a static Word/AcroForm or web form.',
            inDesign: 'Build interactive forms as static AcroForms in InDesign and tag in Acrobat Pro.',
          },
        }
      )
    );
  }

  return findings;
}
