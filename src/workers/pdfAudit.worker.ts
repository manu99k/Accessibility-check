import { parsePdfForAudit, PdfAuditError } from '../engine/pdfParser';
import { buildReportMetrics, runDeterministicAuditEngine } from '../engine/rules/ruleRegistry';
import type { AuditFinding, AuditProgress, AuditReport, ReadingOrderItem } from '../types/audit';

export interface WorkerAuditRequest {
  type: 'START_AUDIT';
  bytes: Uint8Array;
  fileName: string;
  password?: string;
  confidenceThreshold?: number;
}

export type WorkerAuditMessage =
  | { type: 'PROGRESS'; progress: AuditProgress }
  | {
      type: 'COMPLETE';
      report: AuditReport;
      baseFindings: AuditFinding[];
      pageSummaries: AuditReport['pageSummaries'];
      formFieldResults: AuditReport['formFieldResults'];
      readingOrderByPage: Record<number, ReadingOrderItem[]>;
      headingHierarchyLevels: string[];
      pageContextsForAi: Array<{
        pageNumber: number;
        widthPt: number;
        heightPt: number;
        extractedText: string;
        structureSummary: string;
        figures: Array<{ index: number; alt: string; actualText: string }>;
        links: Array<{ text: string; contents: string; url: string }>;
        formFields: Array<{ name: string; tu: string; type: string; required: boolean }>;
      }>;
    }
  | {
      type: 'ERROR';
      code: 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD' | 'CORRUPT_PDF' | 'UNKNOWN';
      message: string;
    };

self.onmessage = async (event: MessageEvent<WorkerAuditRequest>) => {
  const msg = event.data;
  if (msg.type !== 'START_AUDIT') return;

  const startedAt = performance.now();

  try {
    const emitProgress = (progress: AuditProgress) => {
      const response: WorkerAuditMessage = { type: 'PROGRESS', progress };
      self.postMessage(response);
    };

    const context = await parsePdfForAudit(msg.bytes, msg.fileName, msg.password, emitProgress);
    const baseFindings = await runDeterministicAuditEngine(context, emitProgress);

    emitProgress({
      phase: 'compiling',
      label: 'Compiling WCAG 2.1 Level AA, EN/FR Field Matrix & Human Review Queue...',
      percent: 94,
    });

    const pageSummaries: AuditReport['pageSummaries'] = context.pages.map((p) => ({
      pageNumber: p.pageNumber,
      widthPt: p.widthPt,
      heightPt: p.heightPt,
      detectedLanguage: p.detectedLanguage,
      textSample: p.fullText.slice(0, 140),
      tagCount: p.structRoleSequence.length,
      formFieldCount: p.formFields.length,
      linkCount: p.links.length,
      figureCount: p.figures.length,
      issueCount: 0,
    }));

    const formFieldResults: AuditReport['formFieldResults'] = context.pages.flatMap((p) =>
      p.formFields.map((f) => ({
        pageNumber: f.pageNumber,
        annotId: f.annotId,
        name: f.name,
        tu: f.tu,
        nearbyLabel: f.nearbyLabel,
        fieldType: f.isPushButton
          ? 'PushButton'
          : f.isRadio
            ? 'RadioGroup'
            : f.isCheckBox
              ? 'CheckBox'
              : f.fieldType,
        isRequired: f.isRequired,
        inStructTreeAsForm: f.inStructTreeAsForm,
        detectedLanguage: f.detectedLanguage,
        tooltipLanguage: f.tooltipLanguage,
        hasLanguageMismatch: f.hasLanguageMismatch,
        jsAlertCount: f.jsActions.reduce((s, js) => s + js.alerts.length, 0),
      }))
    );

    const readingOrderByPage: Record<number, ReadingOrderItem[]> = {};
    for (const p of context.pages) {
      readingOrderByPage[p.pageNumber] = p.readingOrderItems;
    }

    const durationMs = Math.round(performance.now() - startedAt);
    const report = buildReportMetrics(
      context.profile,
      baseFindings,
      pageSummaries,
      durationMs,
      false,
      [],
      msg.confidenceThreshold ?? 85,
      {},
      formFieldResults,
      readingOrderByPage
    );

    const pageContextsForAi = context.pages.map((p) => ({
      pageNumber: p.pageNumber,
      widthPt: p.widthPt,
      heightPt: p.heightPt,
      extractedText: p.fullText.slice(0, 3200),
      structureSummary: p.structRoleSequence.slice(0, 120).join(' > '),
      figures: p.figures.map((f, idx) => ({
        index: idx + 1,
        alt: f.alt,
        actualText: f.actualText,
      })),
      links: p.links.map((l) => ({
        text: l.text,
        contents: l.contents,
        url: l.url,
      })),
      formFields: p.formFields.map((ff) => ({
        name: ff.name,
        tu: ff.tu,
        type: ff.fieldType,
        required: ff.isRequired,
      })),
    }));

    const doneMsg: WorkerAuditMessage = {
      type: 'COMPLETE',
      report,
      baseFindings,
      pageSummaries: report.pageSummaries,
      formFieldResults,
      readingOrderByPage,
      headingHierarchyLevels: context.headingHierarchySummary.levels,
      pageContextsForAi,
    };
    self.postMessage(doneMsg);
  } catch (err: unknown) {
    if (err instanceof PdfAuditError) {
      const errMsg: WorkerAuditMessage = {
        type: 'ERROR',
        code: err.code,
        message: err.message,
      };
      self.postMessage(errMsg);
      return;
    }

    const errMsg: WorkerAuditMessage = {
      type: 'ERROR',
      code: 'UNKNOWN',
      message: err instanceof Error ? err.message : 'Unexpected failure during PDF audit.',
    };
    self.postMessage(errMsg);
  }
};
