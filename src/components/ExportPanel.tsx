import { FileCode2, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import type { AuditReport, PairedParityReport } from '../types/audit';
import { REVIEW_REASON_LABELS } from '../types/audit';
import {
  exportReportHtml,
  exportReportJiraCsv,
  exportReportJson,
} from '../utils/exportReport';
import {
  LanguageBadge,
  LanguageMismatchBadge,
  LanguagePackLabel,
  StatusIndicator,
  VerificationSourceLabel,
} from './StatusPrimitives';

interface ExportPanelProps {
  report: AuditReport;
  pairedParity?: PairedParityReport | null;
}

export function ExportPanel({ report, pairedParity }: ExportPanelProps) {
  const actionableCount = report.findings.filter(
    (f) => f.status === 'Fail' || f.status === 'Needs Human Review'
  ).length;

  const reviewItems = report.findings.filter(
    (f) => f.status === 'Needs Human Review' || Boolean(f.reviewerDecision)
  );

  return (
    <section aria-labelledby="export-heading" className="space-y-6">
      <div className="no-print bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div>
          <h2 id="export-heading" className="text-lg font-bold text-slate-900">
            Export Audit Artifacts
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Download structured JSON, Jira-importable CSV tickets, or a standalone HTML/PDF report.
            All exports include <span className="font-mono">detectedLanguage</span>,{' '}
            <span className="font-mono">languagePackUsed</span>, confidence %, review reason
            codes, human reviewer decisions/notes, and distinguish Automated vs Human-verified
            results.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 pt-2">
          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileCode2 className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>Structured JSON</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Includes <span className="font-mono">detectedLanguage</span>,{' '}
                <span className="font-mono">languagePackUsed</span>,{' '}
                <span className="font-mono">formFieldResults</span>, review metadata, and{' '}
                {pairedParity ? 'paired EN/FR parity checks.' : 'reviewer decisions.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportReportJson(report, pairedParity)}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
            >
              Download JSON
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>Jira-Importable CSV</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Exports {actionableCount + (pairedParity?.parityFindings.length ?? 0)} actionable
                items with EN/FR language tags, confidence %, verification source, and fixes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportReportJiraCsv(report, pairedParity)}
              className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Download Jira CSV
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileText className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>Standalone HTML Report</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Self-contained HTML report with Form Language breakdown, &ldquo;Items requiring
                human review&rdquo;, and {pairedParity ? 'EN/FR Parity matrix.' : 'Automated vs Human-verified indicators.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportReportHtml(report, pairedParity)}
              className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Download HTML
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Printer className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>Print / Save as PDF</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Prints the formatted summary below including EN/FR language badges and human review items.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Print / Save PDF
            </button>
          </div>
        </div>
      </div>

      {/* Printable Executive Summary */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="border-b border-slate-200 pb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">
              Printable Audit Summary — {report.profile.fileName}
            </h3>
            <LanguageBadge lang={report.profile.detectedLanguage} />
            <LanguagePackLabel pack={report.profile.languagePackUsed} />
          </div>
          <span className="text-xs font-mono text-slate-500">
            {new Date(report.auditedAt).toLocaleString()}
          </span>
        </div>

        <div className="text-xs text-slate-700 space-y-1">
          <p>
            Overall Status: <strong className="text-slate-900">{report.summary.overallStatus}</strong>
          </p>
          <p className="font-mono">
            Automated Pass: {report.summary.automatedPassCount} · Automated Fail:{' '}
            {report.summary.automatedFailCount} · Needs Human Review (Unresolved):{' '}
            {report.summary.unresolvedReviewCount} · Resolved by Human:{' '}
            {report.summary.resolvedReviewCount}/{report.summary.totalReviewItems} (Pass:{' '}
            {report.summary.humanConfirmedPassCount}, Fail: {report.summary.humanConfirmedFailCount},
            N/A: {report.summary.humanConfirmedNaCount})
          </p>
        </div>

        {/* Dedicated Printable Section: Items requiring human review */}
        <div className="space-y-2.5">
          <h4 className="text-sm font-bold text-amber-950 border-b border-amber-200 pb-1.5">
            Items Requiring Human Review ({reviewItems.length})
          </h4>
          {reviewItems.length === 0 ? (
            <p className="text-xs text-slate-600">No items flagged for human review.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Lang / Pack</th>
                    <th className="py-2 pr-3 font-medium">Reason</th>
                    <th className="py-2 pr-3 font-medium">Source</th>
                    <th className="py-2 pr-3 font-medium">Page</th>
                    <th className="py-2 pr-3 font-medium">WCAG</th>
                    <th className="py-2 pr-3 font-medium">Review Question &amp; Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reviewItems.map((item) => (
                    <tr key={`rev-${item.id}`}>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <StatusIndicator status={item.status} />
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <LanguageBadge lang={item.detectedLanguage} />
                          <LanguagePackLabel pack={item.languagePackUsed} />
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-amber-900 whitespace-nowrap">
                        {item.reviewReasonCode
                          ? `${REVIEW_REASON_LABELS[item.reviewReasonCode]} (${item.reviewReasonCode})`
                          : '—'}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <VerificationSourceLabel source={item.verificationSource} />
                      </td>
                      <td className="py-2 pr-3 font-mono tabular-nums whitespace-nowrap">
                        {item.pageNumber ?? 'Doc'}
                      </td>
                      <td className="py-2 pr-3 font-mono whitespace-nowrap">
                        {item.wcagSC.join(', ')}
                      </td>
                      <td className="py-2 pr-3 text-slate-800">
                        <div className="font-semibold">
                          {item.ruleTitle}{' '}
                          <span className="font-mono font-normal text-slate-500">
                            (Suggested: {item.toolSuggestedVerdict} @ {item.confidence}%)
                          </span>
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          {item.reviewQuestion || item.whatsWrong}
                        </div>
                        {item.reviewerDecision && (
                          <div className="mt-1 text-emerald-800 font-medium">
                            Human Decision: {item.reviewerDecision}
                            {item.reviewerNote ? ` — "${item.reviewerNote}"` : ''}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Complete Findings Table */}
        <div className="space-y-2.5">
          <h4 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-1.5">
            All Audit Findings ({report.findings.length})
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Lang / Pack</th>
                  <th className="py-2 pr-3 font-medium">Source</th>
                  <th className="py-2 pr-3 font-medium">Severity</th>
                  <th className="py-2 pr-3 font-medium">Page</th>
                  <th className="py-2 pr-3 font-medium">WCAG 2.1</th>
                  <th className="py-2 pr-3 font-medium">Finding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.findings.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <StatusIndicator status={f.status} />
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <LanguageBadge lang={f.detectedLanguage} />
                        <LanguagePackLabel pack={f.languagePackUsed} />
                        {f.hasLanguageMismatch && <LanguageMismatchBadge />}
                      </div>
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <VerificationSourceLabel source={f.verificationSource} />
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">{f.severity}</td>
                    <td className="py-2 pr-3 font-mono tabular-nums whitespace-nowrap">
                      {f.pageNumber ?? 'Doc'}
                    </td>
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">
                      {f.wcagSC.join(', ')} ({f.wcagLevel})
                    </td>
                    <td className="py-2 pr-3 text-slate-800">
                      <span className="font-medium">{f.ruleTitle}</span>
                      <span className="font-mono text-slate-500"> ({f.confidence}%)</span>
                      <div className="text-slate-600 mt-0.5">{f.whatsWrong}</div>
                      {f.reviewerNote && (
                        <div className="text-emerald-800 mt-0.5">
                          Reviewer Note: {f.reviewerNote}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
