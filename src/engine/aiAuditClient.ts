import * as pdfjsLib from 'pdfjs-dist';
import type {
  AuditFinding,
  AuditProgress,
  FindingStatus,
  Severity,
  WcagLevel,
  WcagPrinciple,
} from '../types/audit';

export interface PageContextForAi {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  extractedText: string;
  structureSummary: string;
  figures: Array<{ index: number; alt: string; actualText: string }>;
  links: Array<{ text: string; contents: string; url: string }>;
  formFields: Array<{ name: string; tu: string; type: string; required: boolean }>;
}

interface AiCheckMeta {
  title: string;
  wcagSC: string[];
  wcagLevel: WcagLevel;
  wcagPrinciple: WcagPrinciple;
  wcagTechniques: string[];
  matterhornCheckpoint: string;
  pdfuaClause: string;
  en301549Clause: string;
  section508Ref: string;
  defaultSeverity: Severity;
}

const AI_CHECK_CATALOG: Record<string, AiCheckMeta> = {
  'ai-alt-text-quality': {
    title: 'Alt Text Quality and Visual Accuracy',
    wcagSC: ['1.1.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF1', 'G94'],
    matterhornCheckpoint: '13-004',
    pdfuaClause: '7.3',
    en301549Clause: '10.1.1.1',
    section508Ref: 'E205.4 / 1.1.1',
    defaultSeverity: 'Serious',
  },
  'ai-reading-order': {
    title: 'Tag Order vs Visual Reading Order (Columns & Sidebars)',
    wcagSC: ['1.3.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF3', 'G57'],
    matterhornCheckpoint: '01-003',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.3.2',
    section508Ref: 'E205.4 / 1.3.2',
    defaultSeverity: 'Serious',
  },
  'ai-heading-semantics': {
    title: 'Visual Heading Semantics vs Tag Role',
    wcagSC: ['1.3.1', '2.4.6'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF9'],
    matterhornCheckpoint: '14-001',
    pdfuaClause: '7.4',
    en301549Clause: '10.1.3.1 / 10.2.4.6',
    section508Ref: 'E205.4 / 1.3.1, 2.4.6',
    defaultSeverity: 'Serious',
  },
  'ai-color-contrast': {
    title: 'Color Contrast for Text (1.4.3) and UI / Graphics (1.4.11)',
    wcagSC: ['1.4.3', '1.4.11'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['G18', 'G145', 'G207'],
    matterhornCheckpoint: '04-001',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.4.3 / 10.1.4.11',
    section508Ref: 'E205.4 / 1.4.3, 1.4.11',
    defaultSeverity: 'Serious',
  },
  'ai-color-alone': {
    title: 'Information Conveyed by Color Alone',
    wcagSC: ['1.4.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['G14', 'G182'],
    matterhornCheckpoint: '04-001',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.4.1',
    section508Ref: 'E205.4 / 1.4.1',
    defaultSeverity: 'Moderate',
  },
  'ai-text-reflow-sensory': {
    title: 'Text Size, Reflow Suitability, Sensory Characteristics & Orientation',
    wcagSC: ['1.4.4', '1.4.10', '1.3.3', '1.3.4'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['G142', 'G96'],
    matterhornCheckpoint: '01-005',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.4.4 / 10.1.4.10 / 10.1.3.3 / 10.1.3.4',
    section508Ref: 'E205.4 / 1.4.4, 1.4.10, 1.3.3, 1.3.4',
    defaultSeverity: 'Moderate',
  },
  'ai-links-forms-clarity': {
    title: 'Link Purpose in Context & Form Label / Error Guidance Clarity',
    wcagSC: ['2.4.4', '3.3.2', '3.3.3', '3.3.4'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Understandable',
    wcagTechniques: ['PDF11', 'G131', 'G85'],
    matterhornCheckpoint: '28-003',
    pdfuaClause: '7.18',
    en301549Clause: '10.2.4.4 / 10.3.3.2 / 10.3.3.3 / 10.3.3.4',
    section508Ref: 'E205.4 / 2.4.4, 3.3.2, 3.3.3, 3.3.4',
    defaultSeverity: 'Moderate',
  },
};

interface ApiCheckItem {
  checkId: string;
  applicable: boolean;
  verdict: string;
  suggestedVerdict?: string;
  reviewQuestion?: string;
  confidence: 'High' | 'Medium' | 'Low';
  confidenceScore: number;
  reasoning: string;
  evidence: string;
  whatsWrong: string;
  userImpact: string;
  remediationAcrobat: string;
  remediationWord: string;
  remediationInDesign: string;
  boundingBox?: {
    xPct: number;
    yPct: number;
    wPct: number;
    hPct: number;
  };
}

function normalizeSuggestedVerdict(raw?: string): FindingStatus {
  if (raw === 'Pass') return 'Pass';
  if (raw === 'Fail') return 'Fail';
  if (raw === 'Not Applicable') return 'Not Applicable';
  return 'Needs Human Review';
}

export async function runAiAssistedChecks(
  pdfBytes: Uint8Array,
  password: string | undefined,
  isTagged: boolean,
  pageContexts: PageContextForAi[],
  pagesToAnalyze: number[],
  confidenceThreshold: number,
  onProgress?: (progress: AuditProgress) => void
): Promise<{ findings: AuditFinding[]; analyzedPages: number[]; error?: string }> {
  const findings: AuditFinding[] = [];
  const analyzedPages: number[] = [];

  if (pagesToAnalyze.length === 0) {
    return { findings, analyzedPages };
  }

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  let pdfDoc: pdfjsLib.PDFDocumentProxy;
  try {
    loadingTask = pdfjsLib.getDocument({
      data: pdfBytes.slice(),
      password: password || undefined,
      verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err: unknown) {
    return {
      findings,
      analyzedPages,
      error: err instanceof Error ? err.message : 'Unable to open PDF for AI page rendering.',
    };
  }

  try {
    for (let i = 0; i < pagesToAnalyze.length; i++) {
      const pageNum = pagesToAnalyze[i];
      const ctx = pageContexts.find((c) => c.pageNumber === pageNum);
      if (!ctx) continue;

      onProgress?.({
        phase: 'ai',
        label: `Running Gemini AI-assisted visual & semantic audit (Page ${pageNum}, ${i + 1} of ${pagesToAnalyze.length})`,
        percent: Math.round(((i + 0.5) / pagesToAnalyze.length) * 100),
        currentPage: pageNum,
        totalPages: pagesToAnalyze.length,
      });

      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetScale = Math.min(1.5, 1100 / Math.max(baseViewport.width, baseViewport.height));
      const viewport = page.getViewport({ scale: Math.max(1, targetScale) });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const canvasCtx = canvas.getContext('2d');
      if (!canvasCtx) continue;

      canvasCtx.fillStyle = '#ffffff';
      canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, canvasContext: canvasCtx, viewport }).promise;
      const imageBase64 = canvas.toDataURL('image/jpeg', 0.84);
      page.cleanup();

      const resp = await fetch('/api/ai-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageNumber: pageNum,
          pageWidth: ctx.widthPt,
          pageHeight: ctx.heightPt,
          imageBase64,
          mimeType: 'image/jpeg',
          extractedText: ctx.extractedText,
          structureSummary: ctx.structureSummary,
          figures: ctx.figures,
          links: ctx.links,
          formFields: ctx.formFields,
          isTagged,
        }),
      });

      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `AI audit request failed with HTTP ${resp.status}`);
      }

      const data = (await resp.json()) as { checks?: ApiCheckItem[] };
      analyzedPages.push(pageNum);

      for (const item of data.checks ?? []) {
        if (!item.applicable) continue;
        const meta = AI_CHECK_CATALOG[item.checkId];
        if (!meta) continue;

        const score = Math.max(0, Math.min(100, Math.round(item.confidenceScore ?? 70)));
        const normalizedVerdict: 'Needs Human Review' | 'Flagged suggestion' =
          item.verdict === 'Flagged suggestion' ? 'Flagged suggestion' : 'Needs Human Review';

        const bbox =
          item.boundingBox &&
          item.boundingBox.wPct > 0 &&
          item.boundingBox.hPct > 0
            ? {
                xPct: Math.max(0, Math.min(98, item.boundingBox.xPct)),
                yPct: Math.max(0, Math.min(98, item.boundingBox.yPct)),
                wPct: Math.max(2, Math.min(100, item.boundingBox.wPct)),
                hPct: Math.max(2, Math.min(100, item.boundingBox.hPct)),
              }
            : undefined;

        findings.push({
          id: `${item.checkId}-p${pageNum}-${findings.length + 1}`,
          ruleId: item.checkId,
          ruleTitle: meta.title,
          category: 'AI-Assisted',
          wcagSC: meta.wcagSC,
          wcagLevel: meta.wcagLevel,
          wcagPrinciple: meta.wcagPrinciple,
          wcagTechniques: meta.wcagTechniques,
          matterhornCheckpoint: meta.matterhornCheckpoint,
          pdfuaClause: meta.pdfuaClause,
          en301549Clause: meta.en301549Clause,
          section508Ref: meta.section508Ref,
          severity: normalizedVerdict === 'Flagged suggestion' ? meta.defaultSeverity : 'Moderate',
          status: 'Needs Human Review',
          pageNumber: pageNum,
          elementPath: `/Page[${pageNum}] (AI Visual Inspection)`,
          boundingBox: bbox,
          evidence: item.evidence || 'Visual & structural inspection via Gemini vision model.',
          whatsWrong: item.whatsWrong,
          userImpact: item.userImpact,
          howToFix: {
            acrobatPro: item.remediationAcrobat,
            word: item.remediationWord,
            inDesign: item.remediationInDesign,
          },
          confidence: score,
          needsHumanReview: true,
          reviewReasonCode: score < confidenceThreshold ? 'LOW_CONFIDENCE' : 'AI_JUDGMENT',
          whyUnsure:
            score < confidenceThreshold
              ? `Gemini vision inspection returned ${score}% confidence (below ${confidenceThreshold}% threshold) and requires human judgment.`
              : 'AI-assisted visual and semantic judgments always require human QA verification before Pass/Fail sign-off.',
          reviewQuestion:
            item.reviewQuestion ||
            `Verify Gemini's observation on Page ${pageNum}: ${item.whatsWrong}`,
          reviewChecklist: [
            'Inspect the highlighted area on the Page Viewer.',
            'Compare the rendered page visual against Gemini reasoning below.',
            'Record Confirmed Pass, Confirmed Fail, or Not Applicable.',
          ],
          toolSuggestedVerdict: normalizeSuggestedVerdict(item.suggestedVerdict),
          verificationSource: 'Automated result',
          isAiAssisted: true,
          aiMeta: {
            label: 'AI-assisted, verify',
            verdict: normalizedVerdict,
            confidence: item.confidence || 'Medium',
            confidenceScore: score,
            reasoning: item.reasoning,
          },
        });
      }
    }

    onProgress?.({
      phase: 'ai',
      label: `Completed AI-assisted inspection across ${analyzedPages.length} page(s).`,
      percent: 100,
    });

    return { findings, analyzedPages };
  } catch (err: unknown) {
    return {
      findings,
      analyzedPages,
      error: err instanceof Error ? err.message : 'AI-assisted audit encountered an error.',
    };
  } finally {
    await loadingTask?.destroy().catch(() => undefined);
  }
}
