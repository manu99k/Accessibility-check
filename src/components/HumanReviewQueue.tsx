import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Filter,
  HelpCircle,
  MapPin,
  MinusCircle,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { ReviewerDecisionEntry } from '../engine/rules/ruleRegistry';
import {
  REVIEW_REASON_LABELS,
  type AuditFinding,
  type AuditReport,
  type ReviewerDecision,
  type ReviewReasonCode,
  type Severity,
} from '../types/audit';
import { PdfPageViewer } from './PdfPageViewer';
import {
  LanguageBadge,
  LanguageMismatchBadge,
  LanguagePackLabel,
  ReviewReasonLabel,
  SeverityIndicator,
  StatusIndicator,
  VerificationSourceLabel,
} from './StatusPrimitives';

interface HumanReviewQueueProps {
  report: AuditReport;
  reviewerDecisions: Record<string, ReviewerDecisionEntry>;
  onRecordDecision: (findingId: string, decision: ReviewerDecision, note?: string) => void;
  onClearDecision: (findingId: string) => void;
  pdfBytes: Uint8Array | null;
  password?: string;
  activePage: number;
  onChangePage: (page: number) => void;
  focusedFindingId?: string | null;
  onClearFocusedFinding?: () => void;
}

type ResolutionFilter = 'UNRESOLVED' | 'ALL' | ReviewerDecision;
type LanguageFilter = 'ALL' | 'EN' | 'FR' | 'BILINGUAL' | 'MISMATCH';

const REASON_CODES: ReviewReasonCode[] = [
  'AI_JUDGMENT',
  'LOW_CONFIDENCE',
  'SUBJECTIVE',
  'PARSER_UNCERTAIN',
  'CONFLICTING_SIGNALS',
  'NOT_AUTOMATABLE',
  'UNSUPPORTED',
];

export function HumanReviewQueue({
  report,
  reviewerDecisions,
  onRecordDecision,
  onClearDecision,
  pdfBytes,
  password,
  activePage,
  onChangePage,
  focusedFindingId,
  onClearFocusedFinding,
}: HumanReviewQueueProps) {
  const [resolutionFilter, setResolutionFilter] = useState<ResolutionFilter>('UNRESOLVED');
  const [reasonFilter, setReasonFilter] = useState<ReviewReasonCode | 'ALL'>('ALL');
  const [wcagFilter, setWcagFilter] = useState<string>('ALL');
  const [pageFilter, setPageFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<Severity | 'ALL'>('ALL');
  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [fixTab, setFixTab] = useState<'acrobatPro' | 'word' | 'inDesign'>('acrobatPro');

  const reviewQueueItems = useMemo(() => {
    return report.findings.filter(
      (f) => f.status === 'Needs Human Review' || Boolean(reviewerDecisions[f.id])
    );
  }, [report.findings, reviewerDecisions]);

  const uniqueWcagSCs = useMemo(() => {
    const set = new Set<string>();
    for (const f of reviewQueueItems) {
      for (const sc of f.wcagSC) set.add(sc);
    }
    return Array.from(set).sort();
  }, [reviewQueueItems]);

  const filteredItems = useMemo(() => {
    return reviewQueueItems.filter((f) => {
      const decision = reviewerDecisions[f.id]?.decision;
      if (resolutionFilter === 'UNRESOLVED' && decision) return false;
      if (
        resolutionFilter !== 'UNRESOLVED' &&
        resolutionFilter !== 'ALL' &&
        decision !== resolutionFilter
      ) {
        return false;
      }

      if (reasonFilter !== 'ALL' && f.reviewReasonCode !== reasonFilter) return false;
      if (severityFilter !== 'ALL' && f.severity !== severityFilter) return false;
      if (wcagFilter !== 'ALL' && !f.wcagSC.includes(wcagFilter)) return false;

      if (languageFilter === 'MISMATCH' && !f.hasLanguageMismatch) return false;
      if (
        languageFilter !== 'ALL' &&
        languageFilter !== 'MISMATCH' &&
        f.detectedLanguage !== languageFilter
      ) {
        return false;
      }

      if (pageFilter === 'DOC' && f.pageNumber !== undefined) return false;
      if (pageFilter !== 'ALL' && pageFilter !== 'DOC' && f.pageNumber !== Number(pageFilter)) {
        return false;
      }

      return true;
    });
  }, [
    reviewQueueItems,
    reviewerDecisions,
    resolutionFilter,
    reasonFilter,
    wcagFilter,
    pageFilter,
    severityFilter,
    languageFilter,
  ]);

  // Honor external navigation from FindingsExplorer
  useEffect(() => {
    if (!focusedFindingId) return;
    const match = reviewQueueItems.find((item) => item.id === focusedFindingId);
    if (match) {
      setSelectedId(match.id);
      if (reviewerDecisions[match.id]) {
        setResolutionFilter('ALL');
      }
      if (match.pageNumber) {
        onChangePage(match.pageNumber);
      }
    }
    onClearFocusedFinding?.();
  }, [focusedFindingId, reviewQueueItems, reviewerDecisions, onChangePage, onClearFocusedFinding]);

  const selectedItem = useMemo(() => {
    return filteredItems.find((f) => f.id === selectedId) ?? filteredItems[0] ?? null;
  }, [filteredItems, selectedId]);

  useEffect(() => {
    if (selectedItem) {
      setNoteDraft(reviewerDecisions[selectedItem.id]?.note ?? selectedItem.reviewerNote ?? '');
    } else {
      setNoteDraft('');
    }
  }, [selectedItem, reviewerDecisions]);

  const handleSelectItem = (item: AuditFinding) => {
    setSelectedId(item.id);
    if (item.pageNumber) {
      onChangePage(item.pageNumber);
    }
  };

  const resetFilters = () => {
    setResolutionFilter('ALL');
    setReasonFilter('ALL');
    setWcagFilter('ALL');
    setPageFilter('ALL');
    setSeverityFilter('ALL');
    setLanguageFilter('ALL');
  };

  const pageOverlayItems = useMemo(() => {
    return reviewQueueItems.filter((f) => f.pageNumber === activePage);
  }, [reviewQueueItems, activePage]);

  const unresolvedCount = report.summary.unresolvedReviewCount;
  const resolvedCount = report.summary.resolvedReviewCount;
  const totalReviewCount = report.summary.totalReviewItems;

  return (
    <div className="space-y-5">
      {/* Queue Header & Progress Banner */}
      <section
        aria-labelledby="review-queue-heading"
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="review-queue-heading"
              className="text-lg font-bold text-slate-900 flex items-center gap-2"
            >
              <ClipboardCheck className="w-5 h-5 text-amber-800" aria-hidden="true" />
              <span>Human Review Queue</span>
            </h2>
            <p className="text-xs text-slate-600 max-w-3xl leading-relaxed">
              Every item flagged for manual verification—due to AI judgment, confidence below{' '}
              <span className="font-mono font-semibold">{report.confidenceThreshold}%</span>,
              subjectivity, conflicting signals, parser uncertainty, unsupported features, or
              non-automatable WCAG 2.1 criteria—appears here. Mark each item as{' '}
              <strong>Confirmed Pass</strong>, <strong>Confirmed Fail</strong>, or{' '}
              <strong>Not Applicable</strong>. Confirmed Fail items become regular findings with full
              remediation guidance.
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs bg-slate-50 border border-slate-200 rounded-md px-4 py-2.5 shrink-0">
            <div>
              <div className="text-slate-500">Unresolved</div>
              <div className="text-lg font-bold font-mono tabular-nums text-amber-800">
                {unresolvedCount}
              </div>
            </div>
            <div className="h-8 w-px bg-slate-200" aria-hidden="true" />
            <div>
              <div className="text-slate-500">Resolved</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                {resolvedCount} / {totalReviewCount}
              </div>
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Filter className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>
                Showing {filteredItems.length} of {reviewQueueItems.length} review items
              </span>
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Show all review items</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <div>
              <label htmlFor="review-filter-resolution" className="sr-only">
                Filter by resolution state
              </label>
              <select
                id="review-filter-resolution"
                value={resolutionFilter}
                onChange={(e) => setResolutionFilter(e.target.value as ResolutionFilter)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
              >
                <option value="UNRESOLVED">Unresolved Only ({unresolvedCount})</option>
                <option value="ALL">All Queue Items ({reviewQueueItems.length})</option>
                <option value="Confirmed Pass">Confirmed Pass</option>
                <option value="Confirmed Fail">Confirmed Fail</option>
                <option value="Not Applicable">Not Applicable</option>
              </select>
            </div>

            <div>
              <label htmlFor="review-filter-reason" className="sr-only">
                Filter by reason code
              </label>
              <select
                id="review-filter-reason"
                value={reasonFilter}
                onChange={(e) => setReasonFilter(e.target.value as ReviewReasonCode | 'ALL')}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
              >
                <option value="ALL">All Reason Codes</option>
                {REASON_CODES.map((code) => (
                  <option key={code} value={code}>
                    {REVIEW_REASON_LABELS[code]} ({code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="review-filter-wcag" className="sr-only">
                Filter by WCAG 2.1 criterion
              </label>
              <select
                id="review-filter-wcag"
                value={wcagFilter}
                onChange={(e) => setWcagFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
              >
                <option value="ALL">All WCAG 2.1 SC</option>
                {uniqueWcagSCs.map((sc) => (
                  <option key={sc} value={sc}>
                    WCAG {sc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="review-filter-language" className="sr-only">
                Filter by language
              </label>
              <select
                id="review-filter-language"
                value={languageFilter}
                onChange={(e) => setLanguageFilter(e.target.value as LanguageFilter)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
              >
                <option value="ALL">All Languages</option>
                <option value="EN">English (EN)</option>
                <option value="FR">French (FR)</option>
                <option value="BILINGUAL">Bilingual (EN+FR)</option>
                <option value="MISMATCH">Language Mismatches</option>
              </select>
            </div>

            <div>
              <label htmlFor="review-filter-page" className="sr-only">
                Filter by page
              </label>
              <select
                id="review-filter-page"
                value={pageFilter}
                onChange={(e) => setPageFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
              >
                <option value="ALL">All Pages</option>
                <option value="DOC">Doc-wide</option>
                {Array.from({ length: report.profile.pageCount }, (_, i) => i + 1).map((p) => (
                  <option key={p} value={String(p)}>
                    Page {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="review-filter-severity" className="sr-only">
                Filter by severity
              </label>
              <select
                id="review-filter-severity"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as Severity | 'ALL')}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
              >
                <option value="ALL">All Severities</option>
                <option value="Critical">Critical</option>
                <option value="Serious">Serious</option>
                <option value="Moderate">Moderate</option>
                <option value="Minor">Minor</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Split Workspace: Queue List & Review Card (Left) + Highlighted Page Viewer (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {/* Queue List */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              Review Queue Items (Click to inspect highlighted region & verify)
            </div>
            {filteredItems.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600 space-y-2">
                <p>No review items match the active filters.</p>
                {resolutionFilter === 'UNRESOLVED' && resolvedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setResolutionFilter('ALL')}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    View all {resolvedCount} human-verified review items
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 max-h-[340px] overflow-y-auto">
                {filteredItems.map((item) => {
                  const isSelected = selectedItem?.id === item.id;
                  const decision = reviewerDecisions[item.id]?.decision;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectItem(item)}
                        className={`w-full text-left px-4 py-3 transition-colors flex flex-col gap-1.5 ${
                          isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusIndicator status={item.status} />
                            {item.reviewReasonCode && (
                              <ReviewReasonLabel code={item.reviewReasonCode} />
                            )}
                            <LanguageBadge lang={item.detectedLanguage} />
                            <LanguagePackLabel pack={item.languagePackUsed} />
                            {item.hasLanguageMismatch && <LanguageMismatchBadge />}
                            {decision && (
                              <span className="text-xs font-semibold text-emerald-800">
                                · {decision}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-mono tabular-nums text-slate-600">
                            {item.pageNumber ? `Page ${item.pageNumber}` : 'Doc-wide'} ·{' '}
                            {item.confidence}% conf · WCAG {item.wcagSC.join(', ')}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {item.ruleTitle}
                          </span>
                          <SeverityIndicator severity={item.severity} />
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2">
                          {item.reviewQuestion || item.whatsWrong}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Selected Review Workstation */}
          {selectedItem && (
            <article
              aria-labelledby="review-item-title"
              className="bg-white border border-slate-200 rounded-lg p-5 space-y-5"
            >
              {/* Header & Metadata */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-600">
                    <span>{selectedItem.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {selectedItem.pageNumber
                        ? `Page ${selectedItem.pageNumber}`
                        : 'Document-wide'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>WCAG {selectedItem.wcagSC.join(', ')} ({selectedItem.wcagLevel})</span>
                  </div>
                  <h3 id="review-item-title" className="text-base font-bold text-slate-900">
                    {selectedItem.ruleTitle}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <StatusIndicator status={selectedItem.status} />
                    {selectedItem.reviewReasonCode && (
                      <ReviewReasonLabel code={selectedItem.reviewReasonCode} />
                    )}
                    <LanguageBadge lang={selectedItem.detectedLanguage} />
                    <LanguagePackLabel pack={selectedItem.languagePackUsed} />
                    {selectedItem.hasLanguageMismatch && <LanguageMismatchBadge />}
                    <VerificationSourceLabel source={selectedItem.verificationSource} />
                    <SeverityIndicator severity={selectedItem.severity} />
                  </div>
                </div>

                {selectedItem.pageNumber && (
                  <button
                    type="button"
                    onClick={() => onChangePage(selectedItem.pageNumber!)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0"
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Highlight Page {selectedItem.pageNumber}</span>
                  </button>
                )}
              </div>

              {/* Confidence, Suggested Verdict & Bounding Box Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
                <div>
                  <div className="text-slate-500">Tool Suggested Verdict</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedItem.toolSuggestedVerdict}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Automated Confidence</div>
                  <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {selectedItem.confidence}% (Threshold: {report.confidenceThreshold}%)
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Bounding Box / Location</div>
                  <div className="font-mono tabular-nums text-slate-900 mt-0.5 truncate">
                    {selectedItem.boundingBox
                      ? `x:${selectedItem.boundingBox.xPct.toFixed(1)}% y:${selectedItem.boundingBox.yPct.toFixed(1)}% w:${selectedItem.boundingBox.wPct.toFixed(1)}% h:${selectedItem.boundingBox.hPct.toFixed(1)}%`
                      : selectedItem.elementPath || 'Document-wide'}
                  </div>
                </div>
              </div>

              {/* Observation, Why Unsure & Review Question / Checklist */}
              <div className="space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-700">What the Tool Observed</div>
                  <div className="mt-1 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded px-3 py-2 break-words">
                    {selectedItem.evidence}
                  </div>
                  <p className="mt-1.5 text-sm text-slate-800 leading-relaxed">
                    {selectedItem.whatsWrong}
                  </p>
                </div>

                {selectedItem.whyUnsure && (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-md p-3.5 space-y-1">
                    <div className="font-semibold text-amber-950 flex items-center gap-1.5">
                      <HelpCircle className="w-4 h-4 text-amber-800" aria-hidden="true" />
                      <span>Why Automated Tool Is Unsure</span>
                    </div>
                    <p className="text-xs text-amber-900 leading-relaxed">{selectedItem.whyUnsure}</p>
                  </div>
                )}

                {selectedItem.aiMeta && (
                  <div className="bg-indigo-50/70 border border-indigo-200 rounded-md p-3.5 space-y-1 text-indigo-950">
                    <div className="font-semibold flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                      <span>Gemini Visual Reasoning ({selectedItem.aiMeta.confidenceScore}%)</span>
                    </div>
                    <p className="text-xs text-indigo-900 leading-relaxed">
                      {selectedItem.aiMeta.reasoning}
                    </p>
                  </div>
                )}

                <div className="bg-blue-50/60 border border-blue-200 rounded-md p-4 space-y-2.5">
                  <div className="text-xs font-bold text-blue-950">
                    Reviewer Verification Question & Checklist
                  </div>
                  <p className="text-sm font-medium text-slate-900">
                    {selectedItem.reviewQuestion ||
                      'Verify whether this requirement conforms to WCAG 2.1 AA and PDF/UA-1.'}
                  </p>
                  {selectedItem.reviewChecklist && selectedItem.reviewChecklist.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1 text-xs text-slate-800">
                      {selectedItem.reviewChecklist.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Reviewer Decision Controls */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    Record Human Verification Decision
                  </span>
                  {reviewerDecisions[selectedItem.id] && (
                    <span className="text-xs font-mono text-emerald-700">
                      Saved at{' '}
                      {new Date(reviewerDecisions[selectedItem.id].reviewedAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`reviewer-note-${selectedItem.id}`}
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Reviewer Note (included in JSON, CSV, and printable exports)
                  </label>
                  <textarea
                    id={`reviewer-note-${selectedItem.id}`}
                    rows={2}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Document what you observed in Acrobat Pro, NVDA/JAWS, or keyboard testing..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onRecordDecision(selectedItem.id, 'Confirmed Pass', noteDraft.trim())
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                      reviewerDecisions[selectedItem.id]?.decision === 'Confirmed Pass'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Confirmed Pass</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onRecordDecision(selectedItem.id, 'Confirmed Fail', noteDraft.trim())
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                      reviewerDecisions[selectedItem.id]?.decision === 'Confirmed Fail'
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-white text-red-800 border-red-300 hover:bg-red-50'
                    }`}
                  >
                    <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Confirmed Fail</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onRecordDecision(selectedItem.id, 'Not Applicable', noteDraft.trim())
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                      reviewerDecisions[selectedItem.id]?.decision === 'Not Applicable'
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Not Applicable</span>
                  </button>

                  {reviewerDecisions[selectedItem.id] && (
                    <button
                      type="button"
                      onClick={() => onClearDecision(selectedItem.id)}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline ml-auto"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Return to Review Queue</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Remediation Guidance (always accessible, emphasized when Confirmed Fail) */}
              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Fix Guidance (Shown on Confirmed Fail Findings)
                  </span>
                  <div
                    role="tablist"
                    aria-label="Remediation tool guidance"
                    className="inline-flex p-0.5 bg-slate-100 rounded-md"
                  >
                    {(
                      [
                        ['acrobatPro', 'Acrobat Pro'],
                        ['word', 'Word'],
                        ['inDesign', 'InDesign'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={fixTab === key}
                        onClick={() => setFixTab(key)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          fixTab === key
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div
                  role="tabpanel"
                  className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-3.5 leading-relaxed"
                >
                  {selectedItem.howToFix[fixTab]}
                </div>
              </div>
            </article>
          )}
        </div>

        {/* Right: Sticky Highlighted Page Viewer */}
        <div className="lg:col-span-5 lg:sticky lg:top-6">
          <PdfPageViewer
            pdfBytes={pdfBytes}
            password={password}
            pageNumber={activePage}
            totalPages={report.profile.pageCount}
            onChangePage={onChangePage}
            findingsOnPage={pageOverlayItems}
            selectedFindingId={selectedItem?.id ?? null}
            onSelectFinding={(f) => setSelectedId(f.id)}
          />
        </div>
      </div>
    </div>
  );
}
