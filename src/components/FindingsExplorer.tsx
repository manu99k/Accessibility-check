import { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Filter,
  HelpCircle,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  AuditFinding,
  AuditReport,
  FindingStatus,
  Severity,
  StandardId,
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

interface FindingsExplorerProps {
  report: AuditReport;
  pdfBytes: Uint8Array | null;
  password?: string;
  activePage: number;
  onChangePage: (page: number) => void;
  initialWcagFilter: string;
  onClearInitialWcagFilter: () => void;
  onOpenInReviewQueue: (findingId: string) => void;
}

type LanguageFilter = 'ALL' | 'EN' | 'FR' | 'BILINGUAL' | 'MISMATCH';

export function FindingsExplorer({
  report,
  pdfBytes,
  password,
  activePage,
  onChangePage,
  initialWcagFilter,
  onClearInitialWcagFilter,
  onOpenInReviewQueue,
}: FindingsExplorerProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FindingStatus | 'ALL'>('ALL');
  const [severityFilter, setSeverityFilter] = useState<Severity | 'ALL'>('ALL');
  const [standardFilter, setStandardFilter] = useState<StandardId | 'ALL'>('ALL');
  const [wcagFilter, setWcagFilter] = useState<string>(initialWcagFilter || 'ALL');
  const [pageFilter, setPageFilter] = useState<string>('ALL');
  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(
    report.findings[0]?.id ?? null
  );
  const [fixTab, setFixTab] = useState<'acrobatPro' | 'word' | 'inDesign'>('acrobatPro');

  const effectiveWcagFilter = initialWcagFilter || wcagFilter;

  const uniqueWcagSCs = useMemo(() => {
    const set = new Set<string>();
    for (const f of report.findings) {
      for (const sc of f.wcagSC) set.add(sc);
    }
    return Array.from(set).sort();
  }, [report.findings]);

  const filteredFindings = useMemo(() => {
    return report.findings.filter((f) => {
      if (statusFilter !== 'ALL' && f.status !== statusFilter) return false;
      if (severityFilter !== 'ALL' && f.severity !== severityFilter) return false;
      if (effectiveWcagFilter !== 'ALL' && !f.wcagSC.includes(effectiveWcagFilter)) return false;

      if (pageFilter === 'DOC' && f.pageNumber !== undefined) return false;
      if (pageFilter !== 'ALL' && pageFilter !== 'DOC' && f.pageNumber !== Number(pageFilter)) {
        return false;
      }

      if (standardFilter !== 'ALL') {
        if (standardFilter === 'WCAG 2.1' && f.wcagSC.length === 0) return false;
        if (standardFilter === 'PDF/UA-1' && !f.pdfuaClause) return false;
        if (standardFilter === 'Matterhorn 1.1' && !f.matterhornCheckpoint) return false;
        if (standardFilter === 'EN 301 549' && !f.en301549Clause) return false;
        if (standardFilter === 'Section 508' && !f.section508Ref) return false;
      }

      if (languageFilter === 'MISMATCH' && !f.hasLanguageMismatch) return false;
      if (
        languageFilter !== 'ALL' &&
        languageFilter !== 'MISMATCH' &&
        f.detectedLanguage !== languageFilter
      ) {
        return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        const haystack = [
          f.id,
          f.ruleTitle,
          f.whatsWrong,
          f.evidence,
          f.elementPath ?? '',
          f.wcagSC.join(' '),
          f.matterhornCheckpoint,
          f.reviewReasonCode ?? '',
          f.reviewerNote ?? '',
          f.detectedLanguage ?? '',
          f.languagePackUsed ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    report.findings,
    statusFilter,
    severityFilter,
    effectiveWcagFilter,
    pageFilter,
    standardFilter,
    languageFilter,
    search,
  ]);

  const selectedFinding = useMemo(() => {
    return (
      filteredFindings.find((f) => f.id === selectedId) ??
      filteredFindings[0] ??
      null
    );
  }, [filteredFindings, selectedId]);

  const handleSelectFinding = (f: AuditFinding) => {
    setSelectedId(f.id);
    if (f.pageNumber) {
      onChangePage(f.pageNumber);
    }
  };

  const resetAllFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setSeverityFilter('ALL');
    setStandardFilter('ALL');
    setWcagFilter('ALL');
    setPageFilter('ALL');
    setLanguageFilter('ALL');
    onClearInitialWcagFilter();
  };

  const findingsOnActivePage = useMemo(
    () =>
      report.findings.filter(
        (f) =>
          f.pageNumber === activePage &&
          (f.status === 'Fail' || f.status === 'Needs Human Review')
      ),
    [report.findings, activePage]
  );

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <section
        aria-label="Filter audit findings"
        className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Filter className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <span>
              Filter Findings ({filteredFindings.length} of {report.findings.length} shown)
            </span>
          </div>
          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset filters</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
          <div className="lg:col-span-2 relative">
            <label htmlFor="findings-search" className="sr-only">
              Search findings, evidence, or tag paths
            </label>
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="findings-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rule, evidence, tag path..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor="filter-status" className="sr-only">
              Filter by status
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as FindingStatus | 'ALL')}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="Fail">Fail</option>
              <option value="Needs Human Review">Needs Human Review</option>
              <option value="Pass">Pass</option>
              <option value="Not Applicable">Not Applicable</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-severity" className="sr-only">
              Filter by severity
            </label>
            <select
              id="filter-severity"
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

          <div>
            <label htmlFor="filter-wcag" className="sr-only">
              Filter by WCAG 2.1 Success Criterion
            </label>
            <select
              id="filter-wcag"
              value={effectiveWcagFilter}
              onChange={(e) => {
                onClearInitialWcagFilter();
                setWcagFilter(e.target.value);
              }}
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
            <label htmlFor="filter-language" className="sr-only">
              Filter by language
            </label>
            <select
              id="filter-language"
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

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="filter-standard" className="sr-only">
                Filter by standard
              </label>
              <select
                id="filter-standard"
                value={standardFilter}
                onChange={(e) => setStandardFilter(e.target.value as StandardId | 'ALL')}
                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
              >
                <option value="ALL">All Stds</option>
                <option value="WCAG 2.1">WCAG 2.1</option>
                <option value="PDF/UA-1">PDF/UA-1</option>
                <option value="Matterhorn 1.1">Matterhorn</option>
                <option value="EN 301 549">EN 301 549</option>
                <option value="Section 508">Sec 508</option>
              </select>
            </div>
            <div>
              <label htmlFor="filter-page" className="sr-only">
                Filter by page number
              </label>
              <select
                id="filter-page"
                value={pageFilter}
                onChange={(e) => setPageFilter(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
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
          </div>
        </div>
      </section>

      {/* Split Findings + Page Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Findings List + Selected Detail */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              Audit Findings List (Click an item to inspect & jump to page)
            </div>
            {filteredFindings.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600">
                No findings match the current filter criteria.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
                {filteredFindings.map((f) => {
                  const isSelected = selectedFinding?.id === f.id;
                  return (
                    <li key={f.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectFinding(f)}
                        className={`w-full text-left px-4 py-3 transition-colors flex flex-col gap-1.5 ${
                          isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusIndicator status={f.status} />
                            {f.reviewReasonCode && f.status === 'Needs Human Review' && (
                              <ReviewReasonLabel code={f.reviewReasonCode} />
                            )}
                            <SeverityIndicator severity={f.severity} />
                            <LanguageBadge lang={f.detectedLanguage} />
                            <LanguagePackLabel pack={f.languagePackUsed} />
                            {f.hasLanguageMismatch && <LanguageMismatchBadge />}
                            <VerificationSourceLabel source={f.verificationSource} />
                            {f.isAiAssisted && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700">
                                <Sparkles className="w-3 h-3" aria-hidden="true" />
                                <span>AI-assisted, verify</span>
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-mono text-slate-500 tabular-nums">
                            {f.pageNumber ? `Page ${f.pageNumber}` : 'Document'} ·{' '}
                            {f.confidence}% · WCAG {f.wcagSC.join(', ')}
                          </span>
                        </div>

                        <div className="text-sm font-semibold text-slate-900">{f.ruleTitle}</div>
                        <p className="text-xs text-slate-600 line-clamp-2">{f.whatsWrong}</p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Selected Finding Developer Detail Card */}
          {selectedFinding && (
            <article
              aria-labelledby="selected-finding-title"
              className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-mono">
                    <span>{selectedFinding.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>Rule: {selectedFinding.ruleId}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {selectedFinding.pageNumber
                        ? `Page ${selectedFinding.pageNumber}`
                        : 'Document-wide'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Confidence: {selectedFinding.confidence}%</span>
                  </div>
                  <h3 id="selected-finding-title" className="text-base font-bold text-slate-900">
                    {selectedFinding.ruleTitle}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                    <StatusIndicator status={selectedFinding.status} />
                    {selectedFinding.reviewReasonCode && (
                      <ReviewReasonLabel code={selectedFinding.reviewReasonCode} />
                    )}
                    <LanguageBadge lang={selectedFinding.detectedLanguage} />
                    <LanguagePackLabel pack={selectedFinding.languagePackUsed} />
                    {selectedFinding.hasLanguageMismatch && <LanguageMismatchBadge />}
                    <VerificationSourceLabel source={selectedFinding.verificationSource} />
                    <SeverityIndicator severity={selectedFinding.severity} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(selectedFinding.status === 'Needs Human Review' ||
                    Boolean(selectedFinding.reviewerDecision)) && (
                    <button
                      type="button"
                      onClick={() => onOpenInReviewQueue(selectedFinding.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded-md hover:bg-amber-200 whitespace-nowrap shrink-0"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {selectedFinding.reviewerDecision
                          ? 'Edit Human Decision'
                          : 'Review in Queue'}
                      </span>
                    </button>
                  )}

                  {selectedFinding.pageNumber && (
                    <button
                      type="button"
                      onClick={() => onChangePage(selectedFinding.pageNumber!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0"
                    >
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Jump to Page {selectedFinding.pageNumber}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Reviewer Decision Callout when Human-verified */}
              {selectedFinding.reviewerDecision && (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-md p-3.5 space-y-1 text-xs text-emerald-950">
                  <div className="font-semibold flex flex-wrap items-center justify-between gap-2">
                    <span>Human-verified decision: {selectedFinding.reviewerDecision}</span>
                    {selectedFinding.reviewedAt && (
                      <span className="font-mono text-emerald-800">
                        {new Date(selectedFinding.reviewedAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                  {selectedFinding.reviewerNote && (
                    <p className="text-emerald-900">Note: {selectedFinding.reviewerNote}</p>
                  )}
                </div>
              )}

              {/* Review Rationale Callout if Needs Human Review */}
              {selectedFinding.status === 'Needs Human Review' && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-md p-3.5 space-y-1.5 text-xs text-amber-950">
                  <div className="font-semibold flex items-center gap-1.5">
                    <HelpCircle className="w-4 h-4 text-amber-800" aria-hidden="true" />
                    <span>
                      Human Review Required · Suggested verdict:{' '}
                      {selectedFinding.toolSuggestedVerdict} ({selectedFinding.confidence}%)
                    </span>
                  </div>
                  {selectedFinding.whyUnsure && (
                    <p className="text-amber-900">{selectedFinding.whyUnsure}</p>
                  )}
                  {selectedFinding.reviewQuestion && (
                    <p className="font-semibold text-slate-900">
                      Question: {selectedFinding.reviewQuestion}
                    </p>
                  )}
                </div>
              )}

              {/* Standards Reference Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
                <div>
                  <div className="text-slate-500">WCAG 2.1</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {selectedFinding.wcagSC.join(', ')} ({selectedFinding.wcagLevel})
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {selectedFinding.wcagTechniques.join(', ')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Matterhorn 1.1</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {selectedFinding.matterhornCheckpoint}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">PDF/UA-1 (ISO 14289)</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    Clause {selectedFinding.pdfuaClause}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">EN 301 549 / Sec 508</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {selectedFinding.en301549Clause}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {selectedFinding.section508Ref}
                  </div>
                </div>
              </div>

              {/* AI Reasoning Block if applicable */}
              {selectedFinding.aiMeta && (
                <div className="bg-indigo-50/70 border border-indigo-200 rounded-md p-3.5 space-y-1 text-xs text-indigo-950">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    <span>
                      AI-assisted, verify · Verdict: {selectedFinding.aiMeta.verdict}
                    </span>
                    <span className="font-mono tabular-nums">
                      Confidence: {selectedFinding.aiMeta.confidence} ({selectedFinding.aiMeta.confidenceScore}%)
                    </span>
                  </div>
                  <p className="text-indigo-900 leading-relaxed">{selectedFinding.aiMeta.reasoning}</p>
                </div>
              )}

              {/* Location & Evidence */}
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="font-semibold text-slate-700">Element / Tag Path</div>
                    <div className="mt-1 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 break-all">
                      {selectedFinding.elementPath || 'Document Catalog'}
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Bounding Box</div>
                    <div className="mt-1 font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                      {selectedFinding.boundingBox
                        ? `x:${selectedFinding.boundingBox.xPct.toFixed(1)}% y:${selectedFinding.boundingBox.yPct.toFixed(
                            1
                          )}% w:${selectedFinding.boundingBox.wPct.toFixed(1)}% h:${selectedFinding.boundingBox.hPct.toFixed(
                            1
                          )}%`
                        : 'Not localized to a single bounding box'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-slate-700">Extracted Evidence</div>
                  <div className="mt-1 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded px-3 py-2 break-words">
                    {selectedFinding.evidence}
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-slate-700">What Is Wrong</div>
                  <p className="mt-1 text-sm text-slate-800 leading-relaxed">
                    {selectedFinding.whatsWrong}
                  </p>
                </div>

                <div>
                  <div className="font-semibold text-slate-700">User Impact (Screen Reader / Keyboard)</div>
                  <p className="mt-1 text-sm text-slate-700 leading-relaxed">
                    {selectedFinding.userImpact}
                  </p>
                </div>
              </div>

              {/* How to Fix Tabs */}
              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    How to Fix (Remediation Guidance)
                  </span>
                  <div role="tablist" aria-label="Remediation tool instructions" className="inline-flex p-0.5 bg-slate-100 rounded-md">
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
                <div role="tabpanel" className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-3.5 leading-relaxed">
                  {selectedFinding.howToFix[fixTab]}
                </div>
              </div>
            </article>
          )}
        </div>

        {/* Right: Sticky Page Viewer */}
        <div className="lg:col-span-5 lg:sticky lg:top-6">
          <PdfPageViewer
            pdfBytes={pdfBytes}
            password={password}
            pageNumber={activePage}
            totalPages={report.profile.pageCount}
            onChangePage={onChangePage}
            findingsOnPage={findingsOnActivePage}
            selectedFindingId={selectedFinding?.id ?? null}
            onSelectFinding={(f) => setSelectedId(f.id)}
          />
        </div>
      </div>
    </div>
  );
}
