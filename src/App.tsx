import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { runAiAssistedChecks, type PageContextForAi } from './engine/aiAuditClient';
import { comparePairedEnFrReports } from './engine/pairParityChecker';
import { buildReportMetrics, type ReviewerDecisionEntry } from './engine/rules/ruleRegistry';
import type {
  AuditFinding,
  AuditProgress,
  AuditReport,
  DocumentProfile,
  PairedParityReport,
  ReviewerDecision,
} from './types/audit';
import type { WorkerAuditMessage } from './workers/pdfAudit.worker';
import PdfAuditWorker from './workers/pdfAudit.worker?worker';
import { BasicAdobeReport } from './components/BasicAdobeReport';
import { ExportPanel } from './components/ExportPanel';
import { FindingsExplorer } from './components/FindingsExplorer';
import { HumanReviewQueue } from './components/HumanReviewQueue';
import { SummaryDashboard } from './components/SummaryDashboard';
import { UploadWorkspace } from './components/UploadWorkspace';
import {
  generateSampleBasicLayoutPdf,
  generateSampleBilingualFormPdf,
  generateSampleEnFormPdf,
  generateSampleEnFrPairPdfs,
  generateSampleFrFormPdf,
} from './utils/samplePdfGenerator';

type ReportStyle = 'basic' | 'full';
type ActiveView = 'overview' | 'review' | 'findings' | 'export';

interface AuditSessionData {
  profile: DocumentProfile;
  baseFindings: AuditFinding[];
  pageSummaries: AuditReport['pageSummaries'];
  formFieldResults: AuditReport['formFieldResults'];
  readingOrderByPage: AuditReport['readingOrderByPage'];
  headingHierarchyLevels: string[];
  durationMs: number;
  aiChecksEnabled: boolean;
  aiPagesAnalyzed: number[];
}

interface PairedSessionState {
  en: AuditSessionData;
  fr: AuditSessionData;
  enBytes: Uint8Array;
  frBytes: Uint8Array;
}

function loadSessionDecisions(storageKey: string): Record<string, ReviewerDecisionEntry> {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, ReviewerDecisionEntry>;
  } catch {
    return {};
  }
}

export default function App() {
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiPageLimit, setAiPageLimit] = useState(5);
  const [confidenceThreshold, setConfidenceThreshold] = useState(85);

  const [isAuditing, setIsAuditing] = useState(false);
  const [progress, setProgress] = useState<AuditProgress | null>(null);
  const [errorState, setErrorState] = useState<{ code: string; message: string } | null>(null);
  const [aiWarning, setAiWarning] = useState<string | null>(null);

  const [sessionData, setSessionData] = useState<AuditSessionData | null>(null);
  const [pairedSession, setPairedSession] = useState<PairedSessionState | null>(null);
  const [activePairSide, setActivePairSide] = useState<'en' | 'fr'>('en');

  const [reviewerDecisions, setReviewerDecisions] = useState<
    Record<string, ReviewerDecisionEntry>
  >({});

  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [activeFileName, setActiveFileName] = useState<string>('');
  const [activePassword, setActivePassword] = useState<string | undefined>(undefined);

  const [reportStyle, setReportStyle] = useState<ReportStyle>('basic');
  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [activePage, setActivePage] = useState<number>(1);
  const [wcagFilterFromMatrix, setWcagFilterFromMatrix] = useState<string>('');
  const [focusedReviewFindingId, setFocusedReviewFindingId] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const uploadSectionRef = useRef<HTMLDivElement>(null);

  const report = useMemo<AuditReport | null>(() => {
    if (!sessionData) return null;
    return buildReportMetrics(
      sessionData.profile,
      sessionData.baseFindings,
      sessionData.pageSummaries,
      sessionData.durationMs,
      sessionData.aiChecksEnabled,
      sessionData.aiPagesAnalyzed,
      confidenceThreshold,
      reviewerDecisions,
      sessionData.formFieldResults,
      sessionData.readingOrderByPage
    );
  }, [sessionData, confidenceThreshold, reviewerDecisions]);

  const pairedParity = useMemo<PairedParityReport | null>(() => {
    if (!pairedSession) return null;
    const enKey = `pdf-audit-decisions-${pairedSession.en.profile.fileName}-${pairedSession.en.profile.fileSizeBytes}`;
    const frKey = `pdf-audit-decisions-${pairedSession.fr.profile.fileName}-${pairedSession.fr.profile.fileSizeBytes}`;

    const enDecisions = activePairSide === 'en' ? reviewerDecisions : loadSessionDecisions(enKey);
    const frDecisions = activePairSide === 'fr' ? reviewerDecisions : loadSessionDecisions(frKey);

    const enReport = buildReportMetrics(
      pairedSession.en.profile,
      pairedSession.en.baseFindings,
      pairedSession.en.pageSummaries,
      pairedSession.en.durationMs,
      pairedSession.en.aiChecksEnabled,
      pairedSession.en.aiPagesAnalyzed,
      confidenceThreshold,
      enDecisions,
      pairedSession.en.formFieldResults,
      pairedSession.en.readingOrderByPage
    );
    const frReport = buildReportMetrics(
      pairedSession.fr.profile,
      pairedSession.fr.baseFindings,
      pairedSession.fr.pageSummaries,
      pairedSession.fr.durationMs,
      pairedSession.fr.aiChecksEnabled,
      pairedSession.fr.aiPagesAnalyzed,
      confidenceThreshold,
      frDecisions,
      pairedSession.fr.formFieldResults,
      pairedSession.fr.readingOrderByPage
    );

    return comparePairedEnFrReports({
      enReport,
      frReport,
      enHeadingLevels: pairedSession.en.headingHierarchyLevels,
      frHeadingLevels: pairedSession.fr.headingHierarchyLevels,
    });
  }, [pairedSession, activePairSide, confidenceThreshold, reviewerDecisions]);

  const decisionStorageKey = sessionData
    ? `pdf-audit-decisions-${sessionData.profile.fileName}-${sessionData.profile.fileSizeBytes}`
    : null;

  useEffect(() => {
    if (!decisionStorageKey) return;
    try {
      sessionStorage.setItem(decisionStorageKey, JSON.stringify(reviewerDecisions));
    } catch {
      // Ignore storage quota errors in restricted frames
    }
  }, [decisionStorageKey, reviewerDecisions]);

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  const runWorkerAuditPromise = useCallback(
    (
      bytes: Uint8Array,
      fileName: string,
      password?: string,
      labelPrefix?: string
    ): Promise<AuditSessionData> => {
      return new Promise((resolve, reject) => {
        terminateWorker();
        const worker = new PdfAuditWorker();
        workerRef.current = worker;

        worker.onmessage = async (event: MessageEvent<WorkerAuditMessage>) => {
          const msg = event.data;
          if (msg.type === 'PROGRESS') {
            setProgress({
              ...msg.progress,
              label: labelPrefix ? `${labelPrefix}: ${msg.progress.label}` : msg.progress.label,
            });
            return;
          }

          if (msg.type === 'ERROR') {
            terminateWorker();
            reject({ code: msg.code, message: msg.message });
            return;
          }

          if (msg.type === 'COMPLETE') {
            terminateWorker();
            let combinedBaseFindings = msg.baseFindings;
            let aiUsed = false;
            let aiPages: number[] = [];

            if (aiEnabled && msg.pageContextsForAi.length > 0) {
              const pagesToAnalyze = msg.pageContextsForAi
                .slice(0, aiPageLimit)
                .map((p: PageContextForAi) => p.pageNumber);

              const aiResult = await runAiAssistedChecks(
                bytes,
                password,
                msg.report.profile.isTagged,
                msg.pageContextsForAi,
                pagesToAnalyze,
                confidenceThreshold,
                (p) =>
                  setProgress({
                    ...p,
                    label: labelPrefix ? `${labelPrefix}: ${p.label}` : p.label,
                  })
              );

              if (aiResult.error) {
                setAiWarning(
                  `Deterministic audit completed, but AI-assisted checks reported an error: ${aiResult.error}`
                );
              }

              if (aiResult.findings.length > 0 || aiResult.analyzedPages.length > 0) {
                combinedBaseFindings = [...msg.baseFindings, ...aiResult.findings];
                aiUsed = true;
                aiPages = aiResult.analyzedPages;
              }
            }

            resolve({
              profile: msg.report.profile,
              baseFindings: combinedBaseFindings,
              pageSummaries: msg.pageSummaries,
              formFieldResults: msg.formFieldResults,
              readingOrderByPage: msg.readingOrderByPage,
              headingHierarchyLevels: msg.headingHierarchyLevels,
              durationMs: msg.report.durationMs,
              aiChecksEnabled: aiUsed,
              aiPagesAnalyzed: aiPages,
            });
          }
        };

        worker.onerror = (err) => {
          terminateWorker();
          reject({
            code: 'UNKNOWN',
            message: err.message || 'PDF Web Worker encountered an unexpected error.',
          });
        };

        worker.postMessage({
          type: 'START_AUDIT',
          bytes: bytes.slice(),
          fileName,
          password,
          confidenceThreshold,
        });
      });
    },
    [aiEnabled, aiPageLimit, confidenceThreshold, terminateWorker]
  );

  const executeAuditBytes = useCallback(
    async (bytes: Uint8Array, fileName: string, password?: string) => {
      setErrorState(null);
      setAiWarning(null);
      setPairedSession(null);
      setIsAuditing(true);
      setPdfBytes(bytes);
      setActiveFileName(fileName);
      setActivePassword(password);
      setProgress({ phase: 'profiling', label: 'Starting PDF Accessibility Worker...', percent: 2 });

      try {
        const result = await runWorkerAuditPromise(bytes, fileName, password);
        const storageKey = `pdf-audit-decisions-${result.profile.fileName}-${result.profile.fileSizeBytes}`;
        setReviewerDecisions(loadSessionDecisions(storageKey));
        setSessionData(result);
        setActivePage(1);
        setWcagFilterFromMatrix('');
        setActiveView('overview');
      } catch (err: unknown) {
        const typedErr = err as { code?: string; message?: string };
        setErrorState({
          code: typedErr?.code || 'UNKNOWN',
          message: typedErr?.message || 'Unable to complete PDF accessibility audit.',
        });
      } finally {
        setIsAuditing(false);
        setProgress(null);
      }
    },
    [runWorkerAuditPromise]
  );

  const executePairedBytes = useCallback(
    async (
      enBytes: Uint8Array,
      enFileName: string,
      frBytes: Uint8Array,
      frFileName: string
    ) => {
      setErrorState(null);
      setAiWarning(null);
      setIsAuditing(true);
      setProgress({ phase: 'profiling', label: 'Auditing English PDF form...', percent: 5 });

      try {
        const enResult = await runWorkerAuditPromise(enBytes, enFileName, undefined, 'EN PDF');
        const frResult = await runWorkerAuditPromise(frBytes, frFileName, undefined, 'FR PDF');

        const enKey = `pdf-audit-decisions-${enResult.profile.fileName}-${enResult.profile.fileSizeBytes}`;
        setReviewerDecisions(loadSessionDecisions(enKey));

        setPairedSession({
          en: enResult,
          fr: frResult,
          enBytes,
          frBytes,
        });
        setActivePairSide('en');
        setSessionData(enResult);
        setPdfBytes(enBytes);
        setActiveFileName(enFileName);
        setActivePassword(undefined);
        setActivePage(1);
        setWcagFilterFromMatrix('');
        setActiveView('overview');
      } catch (err: unknown) {
        const typedErr = err as { code?: string; message?: string };
        setErrorState({
          code: typedErr?.code || 'UNKNOWN',
          message: typedErr?.message || 'Unable to complete paired EN/FR PDF audit.',
        });
      } finally {
        setIsAuditing(false);
        setProgress(null);
      }
    },
    [runWorkerAuditPromise]
  );

  const handleSwitchPairSide = useCallback(
    (side: 'en' | 'fr') => {
      if (!pairedSession) return;
      const targetSession = side === 'en' ? pairedSession.en : pairedSession.fr;
      const targetBytes = side === 'en' ? pairedSession.enBytes : pairedSession.frBytes;
      const storageKey = `pdf-audit-decisions-${targetSession.profile.fileName}-${targetSession.profile.fileSizeBytes}`;

      setActivePairSide(side);
      setSessionData(targetSession);
      setPdfBytes(targetBytes);
      setActiveFileName(targetSession.profile.fileName);
      setReviewerDecisions(loadSessionDecisions(storageKey));
      setActivePage(1);
    },
    [pairedSession]
  );

  const handleSubmitFile = useCallback(
    async (file: File, password?: string) => {
      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        setErrorState({
          code: 'CORRUPT_PDF',
          message: `Unsupported file type ("${file.name}"). Please upload a valid .pdf document.`,
        });
        return;
      }

      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        executeAuditBytes(bytes, file.name, password);
      } catch {
        setErrorState({
          code: 'CORRUPT_PDF',
          message: 'Unable to read the selected file from disk.',
        });
      }
    },
    [executeAuditBytes]
  );

  const handleSubmitPairFiles = useCallback(
    async (enFile: File, frFile: File) => {
      try {
        const [enBuf, frBuf] = await Promise.all([enFile.arrayBuffer(), frFile.arrayBuffer()]);
        executePairedBytes(
          new Uint8Array(enBuf),
          enFile.name,
          new Uint8Array(frBuf),
          frFile.name
        );
      } catch {
        setErrorState({
          code: 'CORRUPT_PDF',
          message: 'Unable to read one of the paired PDF files from disk.',
        });
      }
    },
    [executePairedBytes]
  );

  const handleRunSampleBasicLayout = useCallback(async () => {
    try {
      const sample = await generateSampleBasicLayoutPdf();
      executeAuditBytes(sample.bytes, sample.fileName);
    } catch (err: unknown) {
      setErrorState({
        code: 'UNKNOWN',
        message: err instanceof Error ? err.message : 'Could not generate Basic Layout sample PDF.',
      });
    }
  }, [executeAuditBytes]);

  const handleRunSampleEn = useCallback(async () => {
    try {
      const sample = await generateSampleEnFormPdf();
      executeAuditBytes(sample.bytes, sample.fileName);
    } catch (err: unknown) {
      setErrorState({
        code: 'UNKNOWN',
        message: err instanceof Error ? err.message : 'Could not generate EN sample PDF.',
      });
    }
  }, [executeAuditBytes]);

  const handleRunSampleFr = useCallback(async () => {
    try {
      const sample = await generateSampleFrFormPdf();
      executeAuditBytes(sample.bytes, sample.fileName);
    } catch (err: unknown) {
      setErrorState({
        code: 'UNKNOWN',
        message: err instanceof Error ? err.message : 'Could not generate FR sample PDF.',
      });
    }
  }, [executeAuditBytes]);

  const handleRunSampleBilingual = useCallback(async () => {
    try {
      const sample = await generateSampleBilingualFormPdf();
      executeAuditBytes(sample.bytes, sample.fileName);
    } catch (err: unknown) {
      setErrorState({
        code: 'UNKNOWN',
        message: err instanceof Error ? err.message : 'Could not generate Bilingual sample PDF.',
      });
    }
  }, [executeAuditBytes]);

  const handleRunSamplePair = useCallback(async () => {
    try {
      const pair = await generateSampleEnFrPairPdfs();
      executePairedBytes(pair.en.bytes, pair.en.fileName, pair.fr.bytes, pair.fr.fileName);
    } catch (err: unknown) {
      setErrorState({
        code: 'UNKNOWN',
        message: err instanceof Error ? err.message : 'Could not generate EN/FR Pair sample PDFs.',
      });
    }
  }, [executePairedBytes]);

  const handleSubmitPassword = useCallback(
    (password: string) => {
      if (!pdfBytes || !activeFileName) return;
      executeAuditBytes(pdfBytes, activeFileName, password);
    },
    [pdfBytes, activeFileName, executeAuditBytes]
  );

  const handleRecordDecision = useCallback(
    (findingId: string, decision: ReviewerDecision, note?: string) => {
      setReviewerDecisions((prev) => ({
        ...prev,
        [findingId]: {
          decision,
          note: note || undefined,
          reviewedAt: new Date().toISOString(),
        },
      }));
    },
    []
  );

  const handleClearDecision = useCallback((findingId: string) => {
    setReviewerDecisions((prev) => {
      const next = { ...prev };
      delete next[findingId];
      return next;
    });
  }, []);

  const handleNewAudit = () => {
    uploadSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const unresolvedCount = report?.summary.unresolvedReviewCount ?? 0;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-blue-700 focus:text-white focus:rounded-md focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Top Bar Contract: 3 zones (Brand wordmark — Nav links — 1 primary CTA) */}
      <header className="no-print bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            PDF Accessibility Auditor
          </a>

          <nav aria-label="Audit views" className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              disabled={!report}
              onClick={() => setReportStyle('basic')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                reportStyle === 'basic' && report
                  ? 'text-blue-700 border-blue-700 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900 disabled:opacity-40'
              }`}
            >
              Basic Report
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={() => {
                setReportStyle('full');
                setActiveView('overview');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                reportStyle === 'full' && activeView === 'overview' && report
                  ? 'text-blue-700 border-blue-700 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900 disabled:opacity-40'
              }`}
            >
              Full Standards Audit
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={() => {
                setReportStyle('full');
                setActiveView('review');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                reportStyle === 'full' && activeView === 'review' && report
                  ? 'text-blue-700 border-blue-700 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900 disabled:opacity-40'
              }`}
            >
              Human Review{report ? ` (${unresolvedCount})` : ''}
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={() => {
                setReportStyle('full');
                setActiveView('export');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                reportStyle === 'full' && activeView === 'export' && report
                  ? 'text-blue-700 border-blue-700 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900 disabled:opacity-40'
              }`}
            >
              Export
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleNewAudit}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Upload PDF
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6 space-y-8">
        <div ref={uploadSectionRef} className="no-print">
          <UploadWorkspace
            aiEnabled={aiEnabled}
            onToggleAi={setAiEnabled}
            aiPageLimit={aiPageLimit}
            onChangeAiPageLimit={setAiPageLimit}
            confidenceThreshold={confidenceThreshold}
            onChangeConfidenceThreshold={setConfidenceThreshold}
            isAuditing={isAuditing}
            progress={progress}
            errorState={errorState}
            onSubmitFile={handleSubmitFile}
            onSubmitPairFiles={handleSubmitPairFiles}
            onRunSampleBasicLayout={handleRunSampleBasicLayout}
            onRunSampleEn={handleRunSampleEn}
            onRunSampleFr={handleRunSampleFr}
            onRunSampleBilingual={handleRunSampleBilingual}
            onRunSamplePair={handleRunSamplePair}
            onSubmitPassword={handleSubmitPassword}
            onClearError={() => setErrorState(null)}
          />
        </div>

        {aiWarning && (
          <div
            role="status"
            className="no-print bg-amber-50 border border-amber-300 rounded-lg px-4 py-3 text-xs text-amber-900"
          >
            {aiWarning}
          </div>
        )}

        {report && (
          <div className="space-y-5">
            {/* Report Mode Switcher: Basic (Adobe Style) vs Full Standards Audit */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Report detail level"
                className="inline-flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={reportStyle === 'basic'}
                  onClick={() => setReportStyle('basic')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    reportStyle === 'basic'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Basic Check (Adobe Style)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={reportStyle === 'full'}
                  onClick={() => setReportStyle('full')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    reportStyle === 'full'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Full Standards Audit (WCAG / PDF/UA / EN-FR)
                </button>
              </div>

              {pairedSession && (
                <div className="inline-flex items-center gap-2 text-xs">
                  <span className="text-slate-600 font-medium">Active Pair Side:</span>
                  <button
                    type="button"
                    onClick={() => handleSwitchPairSide('en')}
                    className={`px-2.5 py-1 rounded border font-semibold ${
                      activePairSide === 'en'
                        ? 'bg-sky-700 text-white border-sky-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchPairSide('fr')}
                    className={`px-2.5 py-1 rounded border font-semibold ${
                      activePairSide === 'fr'
                        ? 'bg-indigo-700 text-white border-indigo-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    FR
                  </button>
                </div>
              )}
            </div>

            {reportStyle === 'basic' ? (
              <BasicAdobeReport
                report={report}
                pdfBytes={pdfBytes}
                password={activePassword}
                activePage={activePage}
                onChangePage={setActivePage}
                onSwitchToFullAudit={() => {
                  setReportStyle('full');
                  setActiveView('overview');
                }}
              />
            ) : (
              <div className="space-y-6">
                {/* Full Standards Report Section Tabs */}
                <div
                  role="tablist"
                  aria-label="Full audit report sections"
                  className="no-print flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit"
                >
                  {(
                    [
                      ['overview', 'Overview & WCAG 2.1 Matrix'],
                      ['review', `Human Review Queue (${unresolvedCount})`],
                      ['findings', `Findings & Page Viewer (${report.findings.length})`],
                      ['export', 'Export & Print'],
                    ] as const
                  ).map(([viewKey, label]) => (
                    <button
                      key={viewKey}
                      type="button"
                      role="tab"
                      aria-selected={activeView === viewKey}
                      onClick={() => setActiveView(viewKey)}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        activeView === viewKey
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {activeView === 'overview' && (
                  <SummaryDashboard
                    report={report}
                    pairedParity={pairedParity}
                    activePairSide={activePairSide}
                    onSwitchPairSide={handleSwitchPairSide}
                    onFilterByWcagSC={(sc) => {
                      setWcagFilterFromMatrix(sc);
                      setActiveView('findings');
                    }}
                    onJumpToPage={(pg) => {
                      setActivePage(pg);
                      setActiveView('findings');
                    }}
                    onOpenReviewQueue={() => setActiveView('review')}
                  />
                )}

                {activeView === 'review' && (
                  <HumanReviewQueue
                    report={report}
                    reviewerDecisions={reviewerDecisions}
                    onRecordDecision={handleRecordDecision}
                    onClearDecision={handleClearDecision}
                    pdfBytes={pdfBytes}
                    password={activePassword}
                    activePage={activePage}
                    onChangePage={setActivePage}
                    focusedFindingId={focusedReviewFindingId}
                    onClearFocusedFinding={() => setFocusedReviewFindingId(null)}
                  />
                )}

                {activeView === 'findings' && (
                  <FindingsExplorer
                    report={report}
                    pdfBytes={pdfBytes}
                    password={activePassword}
                    activePage={activePage}
                    onChangePage={setActivePage}
                    initialWcagFilter={wcagFilterFromMatrix}
                    onClearInitialWcagFilter={() => setWcagFilterFromMatrix('')}
                    onOpenInReviewQueue={(id) => {
                      setFocusedReviewFindingId(id);
                      setActiveView('review');
                    }}
                  />
                )}

                {activeView === 'export' && (
                  <ExportPanel report={report} pairedParity={pairedParity} />
                )}
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="no-print border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            PDF Accessibility Auditor · WCAG 2.1 Level AA, PDF/UA-1 (ISO 14289-1), Matterhorn
            Protocol 1.1, EN 301 549 v3.2.1 &amp; Section 508
          </span>
          <span>Automated checks assist QA review and do not replace manual assistive technology testing.</span>
        </div>
      </footer>
    </div>
  );
}
