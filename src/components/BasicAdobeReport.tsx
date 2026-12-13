import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  ListOrdered,
  MinusCircle,
  Printer,
  XCircle,
} from 'lucide-react';
import {
  buildAdobeReportModel,
  type AdobeCategoryId,
  type AdobeCheckRow,
  type AdobeCheckStatus,
} from '../standards/adobeCheckMap';
import type { AuditReport, ReadingOrderItem } from '../types/audit';
import { PdfPageViewer } from './PdfPageViewer';

interface BasicAdobeReportProps {
  report: AuditReport;
  pdfBytes: Uint8Array | null;
  password?: string;
  activePage: number;
  onChangePage: (page: number) => void;
  onSwitchToFullAudit: () => void;
}

type StatusFilter = 'All' | 'Failed' | 'Needs Manual Check' | 'Passed';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function StatusBadge({ status }: { status: AdobeCheckStatus }) {
  if (status === 'Failed') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded bg-red-50 text-red-800 border border-red-200 whitespace-nowrap shrink-0">
        <XCircle className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
        <span>Failed</span>
      </span>
    );
  }
  if (status === 'Needs Manual Check') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
        <span>Needs Manual Check</span>
      </span>
    );
  }
  if (status === 'Passed') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
        <span>Passed</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
      <MinusCircle className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
      <span>Not Applicable</span>
    </span>
  );
}

export function BasicAdobeReport({
  report,
  pdfBytes,
  password,
  activePage,
  onChangePage,
  onSwitchToFullAudit,
}: BasicAdobeReportProps) {
  const model = useMemo(() => buildAdobeReportModel(report), [report]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'viewer' | 'reading-order'>('viewer');
  const [showReadingOrderPins, setShowReadingOrderPins] = useState<boolean>(true);
  const [selectedReadingOrderIndex, setSelectedReadingOrderIndex] = useState<number | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Record<AdobeCategoryId, boolean>>(
    () => {
      const init = {} as Record<AdobeCategoryId, boolean>;
      for (const cat of model.categories) {
        init[cat.id] = cat.failedCount > 0 || (model.totals.failed === 0 && cat.manualCount > 0);
      }
      return init;
    }
  );

  // Re-initialize open sections when a new PDF is audited
  useEffect(() => {
    const next = {} as Record<AdobeCategoryId, boolean>;
    let firstActionableRow: AdobeCheckRow | null = null;
    for (const cat of model.categories) {
      const hasFail = cat.failedCount > 0;
      const hasManual = cat.manualCount > 0;
      next[cat.id] = hasFail || (model.totals.failed === 0 && hasManual);
      if (!firstActionableRow) {
        firstActionableRow =
          cat.rows.find((r) => r.status === 'Failed') ||
          cat.rows.find((r) => r.status === 'Needs Manual Check') ||
          null;
      }
    }
    setExpandedCategories(next);
    setSelectedRowId(firstActionableRow?.id ?? null);
    if (firstActionableRow?.pageNumber) {
      onChangePage(firstActionableRow.pageNumber);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.id]);

  const toggleCategory = (catId: AdobeCategoryId) => {
    setExpandedCategories((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const handleSelectRow = (row: AdobeCheckRow) => {
    setSelectedRowId(row.id);
    if (row.pageNumber) {
      onChangePage(row.pageNumber);
    }
  };

  const filteredCategories = useMemo(() => {
    return model.categories
      .map((cat) => {
        const rows =
          statusFilter === 'All'
            ? cat.rows
            : cat.rows.filter((r) => r.status === statusFilter);
        return { ...cat, visibleRows: rows };
      })
      .filter((cat) => cat.visibleRows.length > 0);
  }, [model.categories, statusFilter]);

  const findingsOnActivePage = useMemo(() => {
    const pageRows: AuditReport['findings'] = [];
    const seen = new Set<string>();
    for (const cat of model.categories) {
      for (const row of cat.rows) {
        if (
          row.pageNumber === activePage &&
          row.boundingBox &&
          !seen.has(row.finding.id)
        ) {
          seen.add(row.finding.id);
          pageRows.push(row.finding);
        }
      }
    }
    return pageRows;
  }, [model.categories, activePage]);

  const selectedFindingId = useMemo(() => {
    for (const cat of model.categories) {
      const found = cat.rows.find((r) => r.id === selectedRowId);
      if (found) return found.finding.id;
    }
    return null;
  }, [model.categories, selectedRowId]);

  const activeReadingOrder: ReadingOrderItem[] = useMemo(() => {
    return report.readingOrderByPage?.[activePage] ?? [];
  }, [report.readingOrderByPage, activePage]);

  const handleDownloadHtmlReport = () => {
    const title = report.profile.title || report.profile.fileName;
    const sectionsHtml = model.categories
      .filter((c) => c.rows.length > 0)
      .map((cat) => {
        const rowsHtml = cat.rows
          .map(
            (r) => `
          <tr>
            <td style="font-weight:600;color:${
              r.status === 'Failed'
                ? '#991b1b'
                : r.status === 'Needs Manual Check'
                  ? '#92400e'
                  : r.status === 'Passed'
                    ? '#166534'
                    : '#475569'
            }">${escapeHtml(r.status)}</td>
            <td><strong>${escapeHtml(r.checkLabel)}</strong>${
              r.pageNumber ? `<br><span style="color:#64748b;font-size:12px;">Page ${r.pageNumber}</span>` : ''
            }</td>
            <td>${escapeHtml(r.whatIsWrong)}</td>
            <td>${escapeHtml(r.whyItNeedsAccessibility)}</td>
            <td>${escapeHtml(r.howToFix)}</td>
          </tr>`
          )
          .join('');
        return `
        <h2>${escapeHtml(cat.title)} (${cat.failedCount} Failed · ${cat.manualCount} Manual Check · ${cat.passedCount} Passed)</h2>
        <table>
          <thead>
            <tr>
              <th style="width:130px;">Status</th>
              <th style="width:200px;">Check</th>
              <th>What the Issue Is</th>
              <th>Why It Needs Accessibility</th>
              <th>How to Fix (Acrobat Pro)</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>`;
      })
      .join('');

    const readingOrderPagesHtml = Object.entries(report.readingOrderByPage ?? {})
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([pg, items]) => {
        if (!items || items.length === 0) return '';
        const listRows = items
          .map(
            (item) => `
            <tr>
              <td style="font-family:monospace;font-weight:600;">#${item.index}</td>
              <td style="font-family:monospace;">&lt;${escapeHtml(item.role)}&gt;</td>
              <td>${escapeHtml(item.snippet)}${
                item.hasOrderWarning && item.warningReason
                  ? `<br><span style="color:#92400e;font-size:12px;">⚠ ${escapeHtml(item.warningReason)}</span>`
                  : ''
              }</td>
            </tr>`
          )
          .join('');
        return `
          <h3>Page ${escapeHtml(pg)} Reading Order (${items.length} block${items.length === 1 ? '' : 's'})</h3>
          <table>
            <thead>
              <tr>
                <th style="width:60px;">Order</th>
                <th style="width:110px;">Tag</th>
                <th>Content / Alt Text</th>
              </tr>
            </thead>
            <tbody>${listRows}</tbody>
          </table>`;
      })
      .join('');

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>PDF Accessibility Report - ${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; max-width: 1100px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
  h1 { font-size: 22px; margin-bottom: 4px; }
  h2 { font-size: 16px; margin-top: 28px; margin-bottom: 10px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 20px; }
  .cards { display: flex; gap: 12px; margin-bottom: 24px; }
  .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px 16px; min-width: 140px; }
  .card strong { display: block; font-size: 22px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 18px; }
  th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #f8fafc; font-weight: 600; }
</style>
</head>
<body>
  <h1>PDF Accessibility Check Report: ${escapeHtml(title)}</h1>
  <div class="meta">
    File: ${escapeHtml(report.profile.fileName)} · Pages: ${report.profile.pageCount} · Tagged: ${
      report.profile.isTagged ? 'Yes' : 'No'
    } · Language: ${escapeHtml(report.profile.lang || 'Not set')} · Audited: ${new Date(
      report.auditedAt
    ).toLocaleString()}
  </div>
  <div class="cards">
    <div class="card" style="background:#fef2f2;border-color:#fecaca;"><span>Failed</span><strong style="color:#991b1b;">${model.totals.failed}</strong></div>
    <div class="card" style="background:#fffbeb;border-color:#fde68a;"><span>Needs Manual Check</span><strong style="color:#92400e;">${model.totals.manual}</strong></div>
    <div class="card" style="background:#f0fdf4;border-color:#bbf7d0;"><span>Passed</span><strong style="color:#166534;">${model.totals.passed}</strong></div>
  </div>
  ${sectionsHtml}
  ${readingOrderPagesHtml ? `<h2>Extracted Reading Order Sequence</h2>${readingOrderPagesHtml}` : ''}
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.profile.fileName.replace(/\.pdf$/i, '')}-accessibility-report.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-5">
      {/* Document Overview Strip */}
      <section
        aria-label="Basic accessibility summary"
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 uppercase tracking-wide">
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Adobe-Style Accessibility Check</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              {report.profile.title || report.profile.fileName}
            </h2>
            <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>File: {report.profile.fileName}</span>
              <span>·</span>
              <span>{report.profile.pageCount} page(s)</span>
              <span>·</span>
              <span>Tagged: {report.profile.isTagged ? 'Yes' : 'No'}</span>
              <span>·</span>
              <span>Language: {report.profile.lang || 'Not declared'}</span>
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtmlReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download Clean Report (HTML)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* 3 Clear Status Counters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'Failed' ? 'All' : 'Failed')}
            className={`text-left border rounded-md p-3.5 transition-colors ${
              statusFilter === 'Failed'
                ? 'bg-red-50 border-red-400 ring-1 ring-red-400'
                : 'bg-red-50/50 border-red-200 hover:bg-red-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-red-900">Failed Issues</span>
              <XCircle className="w-4 h-4 text-red-600" aria-hidden="true" />
            </div>
            <p className="mt-1 text-2xl font-bold text-red-800 tabular-nums">
              {model.totals.failed}
            </p>
            <p className="text-[11px] text-red-700 mt-0.5">
              Issues that block screen reader users
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(
                statusFilter === 'Needs Manual Check' ? 'All' : 'Needs Manual Check'
              )
            }
            className={`text-left border rounded-md p-3.5 transition-colors ${
              statusFilter === 'Needs Manual Check'
                ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400'
                : 'bg-amber-50/50 border-amber-200 hover:bg-amber-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-950">Needs Manual Check</span>
              <AlertTriangle className="w-4 h-4 text-amber-700" aria-hidden="true" />
            </div>
            <p className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">
              {model.totals.manual}
            </p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Verify visually (contrast, reading order, alt meaning)
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'Passed' ? 'All' : 'Passed')}
            className={`text-left border rounded-md p-3.5 transition-colors ${
              statusFilter === 'Passed'
                ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-400'
                : 'bg-emerald-50/50 border-emerald-200 hover:bg-emerald-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-950">Passed Checks</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-1 text-2xl font-bold text-emerald-800 tabular-nums">
              {model.totals.passed}
            </p>
            <p className="text-[11px] text-emerald-700 mt-0.5">
              Verified automatically without errors
            </p>
          </button>
        </div>

        {/* Filter Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', 'Failed', 'Needs Manual Check', 'Passed'] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setStatusFilter(filter)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  statusFilter === filter
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {filter === 'All'
                  ? `All Checks (${model.totals.total})`
                  : filter === 'Failed'
                    ? `Issues Only (${model.totals.failed})`
                    : filter === 'Needs Manual Check'
                      ? `Manual Check (${model.totals.manual})`
                      : `Passed (${model.totals.passed})`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onSwitchToFullAudit}
            className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-2"
          >
            Need WCAG 2.1 SC, PDF/UA-1, or EN/FR Form Matrix? Open Full Standards Audit
          </button>
        </div>
      </section>

      {/* Main Split: Category Checklist + Interactive Page Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Adobe Accessibility Check Accordion */}
        <div className="lg:col-span-7 space-y-3">
          {filteredCategories.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
              No checks match the selected filter ({statusFilter}).
            </div>
          ) : (
            filteredCategories.map((category) => {
              const isExpanded =
                statusFilter !== 'All' || Boolean(expandedCategories[category.id]);

              return (
                <section
                  key={category.id}
                  aria-label={`${category.title} accessibility checks`}
                  className="bg-white border border-slate-200 rounded-lg overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleCategory(category.id)}
                    className="w-full px-4 py-3.5 bg-slate-50/80 hover:bg-slate-100/80 flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900">{category.title}</h3>
                        <p className="text-xs text-slate-500 truncate">{category.subtitle}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-[11px] font-semibold">
                      {category.failedCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-red-100 text-red-800">
                          {category.failedCount} Failed
                        </span>
                      )}
                      {category.manualCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                          {category.manualCount} Manual
                        </span>
                      )}
                      {category.failedCount === 0 &&
                        category.manualCount === 0 &&
                        category.passedCount > 0 && (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            {category.passedCount} Passed
                          </span>
                        )}
                      {category.failedCount === 0 &&
                        category.manualCount === 0 &&
                        category.passedCount === 0 &&
                        category.naCount > 0 && (
                          <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                            N/A
                          </span>
                        )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="divide-y divide-slate-200 border-t border-slate-200">
                      {category.visibleRows.map((row) => {
                        const isSelected = selectedRowId === row.id;
                        return (
                          <div
                            key={row.id}
                            onClick={() => handleSelectRow(row)}
                            className={`p-4 space-y-2.5 cursor-pointer transition-colors ${
                              isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <StatusBadge status={row.status} />
                                <span className="text-sm font-semibold text-slate-900">
                                  {row.checkLabel}
                                </span>
                              </div>
                              {row.pageNumber && (
                                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                  Page {row.pageNumber}
                                </span>
                              )}
                            </div>

                            <div className="space-y-1.5 text-xs leading-relaxed">
                              <p className="text-slate-800">
                                <strong className="font-semibold text-slate-900">
                                  {row.status === 'Passed' ? 'Result: ' : 'What the issue is: '}
                                </strong>
                                {row.whatIsWrong}
                              </p>
                              <p className="text-slate-600">
                                <strong className="font-semibold text-slate-700">
                                  Why it matters for accessibility:{' '}
                                </strong>
                                {row.whyItNeedsAccessibility}
                              </p>
                            </div>

                            {(row.status === 'Failed' || row.status === 'Needs Manual Check' || isSelected) && (
                              <div className="pt-2 border-t border-slate-200/80 space-y-1.5 text-xs">
                                {row.status !== 'Passed' && row.status !== 'Not Applicable' && (
                                  <p className="text-slate-800">
                                    <strong className="font-semibold text-blue-900">
                                      How to fix (Acrobat Pro):{' '}
                                    </strong>
                                    {row.howToFix}
                                  </p>
                                )}
                                {isSelected && (
                                  <p className="text-[11px] font-mono text-slate-500 break-words">
                                    Tag/Location: {row.elementPath || 'Document'} · {row.evidence}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>

        {/* Right: Sticky PDF Page Viewer + Reading Order Sequence */}
        <div className="no-print lg:col-span-5 lg:sticky lg:top-20 space-y-2.5">
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div role="tablist" aria-label="Page inspection panel" className="inline-flex gap-1 bg-slate-100 p-0.5 rounded-md">
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'viewer'}
                onClick={() => setRightTab('viewer')}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                  rightTab === 'viewer'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Page Preview
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'reading-order'}
                onClick={() => setRightTab('reading-order')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                  rightTab === 'reading-order'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reading Order ({activeReadingOrder.length})</span>
              </button>
            </div>

            {rightTab === 'viewer' && (
              <button
                type="button"
                aria-pressed={showReadingOrderPins}
                onClick={() => setShowReadingOrderPins((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                  showReadingOrderPins
                    ? 'bg-indigo-50 text-indigo-900 border-indigo-300'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showReadingOrderPins ? 'Reading Order # Pins: On' : 'Reading Order # Pins: Off'}</span>
              </button>
            )}
          </div>

          {rightTab === 'viewer' ? (
            <PdfPageViewer
              pdfBytes={pdfBytes}
              password={password}
              pageNumber={activePage}
              totalPages={report.profile.pageCount}
              onChangePage={(pg) => {
                setSelectedReadingOrderIndex(null);
                onChangePage(pg);
              }}
              findingsOnPage={findingsOnActivePage}
              selectedFindingId={selectedFindingId}
              onSelectFinding={(f) => {
                for (const cat of model.categories) {
                  const match = cat.rows.find((r) => r.finding.id === f.id);
                  if (match) {
                    setSelectedRowId(match.id);
                    setExpandedCategories((prev) => ({ ...prev, [cat.id]: true }));
                    break;
                  }
                }
              }}
              readingOrderItems={activeReadingOrder}
              showReadingOrderPins={showReadingOrderPins}
              selectedReadingOrderIndex={selectedReadingOrderIndex}
              onSelectReadingOrderItem={(item) => setSelectedReadingOrderIndex(item.index)}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Page {activePage} Logical Reading Order
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    Verify top-to-bottom, left-to-right column &amp; sidebar flow with images in context.
                  </p>
                </div>
                <div className="flex items-center gap-1 text-xs">
                  <button
                    type="button"
                    disabled={activePage <= 1}
                    onClick={() => onChangePage(Math.max(1, activePage - 1))}
                    className="px-2 py-1 border border-slate-300 rounded bg-white disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="font-mono text-[11px] px-1">
                    {activePage}/{report.profile.pageCount}
                  </span>
                  <button
                    type="button"
                    disabled={activePage >= report.profile.pageCount}
                    onClick={() => onChangePage(Math.min(report.profile.pageCount, activePage + 1))}
                    className="px-2 py-1 border border-slate-300 rounded bg-white disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>

              <div className="max-h-[620px] overflow-y-auto divide-y divide-slate-200">
                {activeReadingOrder.length === 0 ? (
                  <p className="p-6 text-xs text-slate-600 text-center">
                    No readable text or figure blocks extracted on Page {activePage}.
                  </p>
                ) : (
                  activeReadingOrder.map((item) => (
                    <button
                      key={`ro-list-${item.pageNumber}-${item.index}`}
                      type="button"
                      onClick={() => {
                        setSelectedReadingOrderIndex(item.index);
                        setShowReadingOrderPins(true);
                        setRightTab('viewer');
                      }}
                      className={`w-full text-left px-4 py-2.5 flex items-start gap-2.5 hover:bg-slate-50 transition-colors ${
                        selectedReadingOrderIndex === item.index ? 'bg-blue-50/70' : ''
                      }`}
                    >
                      <span
                        className={`mt-0.5 min-w-5 h-5 px-1 rounded-full text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0 ${
                          item.hasOrderWarning
                            ? 'bg-amber-700 text-white'
                            : 'bg-indigo-700 text-white'
                        }`}
                      >
                        {item.index}
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                            &lt;{item.role}&gt;
                          </span>
                          {item.hasOrderWarning && (
                            <span className="text-[10px] font-semibold text-amber-800">
                              Check order jump
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-800 break-words">{item.snippet}</p>
                        {item.warningReason && (
                          <p className="text-[11px] text-amber-800">{item.warningReason}</p>
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
