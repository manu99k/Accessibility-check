import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileWarning,
  GitCompare,
  ShieldAlert,
} from 'lucide-react';
import type { AuditReport, PairedParityReport, WcagPrinciple } from '../types/audit';
import {
  CoverageClassificationLabel,
  LanguageBadge,
  LanguageMismatchBadge,
  LanguagePackLabel,
  StatusIndicator,
  VerificationSourceLabel,
} from './StatusPrimitives';

interface SummaryDashboardProps {
  report: AuditReport;
  pairedParity?: PairedParityReport | null;
  activePairSide?: 'en' | 'fr';
  onSwitchPairSide?: (side: 'en' | 'fr') => void;
  onFilterByWcagSC: (sc: string) => void;
  onJumpToPage: (pageNumber: number) => void;
  onOpenReviewQueue: () => void;
}

const PRINCIPLES: WcagPrinciple[] = ['Perceivable', 'Operable', 'Understandable', 'Robust'];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SummaryDashboard({
  report,
  pairedParity,
  activePairSide = 'en',
  onSwitchPairSide,
  onFilterByWcagSC,
  onJumpToPage,
  onOpenReviewQueue,
}: SummaryDashboardProps) {
  const {
    profile,
    summary,
    wcagMatrix,
    matterhornCoverage,
    pageSummaries,
    formFieldResults,
  } = report;

  const hasFailures = summary.byStatus.Fail > 0;
  const hasUnresolved = summary.hasUnresolvedReviews;
  const isAllVerifiedPass = !hasFailures && !hasUnresolved;
  const isXfa = profile.isXFA;

  const fullyAutoCount = wcagMatrix.filter(
    (w) => w.coverageClassification === 'Fully automated'
  ).length;
  const partlyAutoCount = wcagMatrix.filter(
    (w) => w.coverageClassification === 'Partly automated + review'
  ).length;
  const manualOnlyCount = wcagMatrix.filter(
    (w) => w.coverageClassification === 'Manual only'
  ).length;

  return (
    <div className="space-y-8">
      {/* Dynamic XFA Warning */}
      {isXfa && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 rounded-lg p-5 flex items-start gap-3"
        >
          <FileWarning className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 text-sm text-amber-950">
            <h2 className="font-semibold">Dynamic form: not supported yet</h2>
            <p className="text-amber-900">
              This PDF contains an Adobe XFA entry ({profile.xfaEntryType || 'XFA'}). Static
              structure-tree and AcroForm rules were skipped; only generic document-level checks
              ran. Convert dynamic XFA forms to static PDF/UA AcroForms or accessible HTML for full
              automated verification.
            </p>
          </div>
        </div>
      )}

      {/* Paired EN vs FR Parity Section */}
      {pairedParity && (
        <section
          aria-labelledby="paired-parity-heading"
          className="bg-white border border-slate-300 rounded-lg overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <GitCompare className="w-5 h-5 text-blue-700" aria-hidden="true" />
                <h2 id="paired-parity-heading" className="text-base font-bold text-slate-900">
                  Paired Form Parity Report (EN vs FR)
                </h2>
                <span
                  className={`px-2 py-0.5 text-xs font-mono font-bold rounded border ${
                    pairedParity.mismatchCount > 0
                      ? 'bg-red-50 text-red-800 border-red-300'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  }`}
                >
                  {pairedParity.mismatchCount} Mismatch
                  {pairedParity.mismatchCount === 1 ? '' : 'es'}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Comparing <span className="font-mono font-semibold">{pairedParity.enFileName}</span>{' '}
                (EN) vs <span className="font-mono font-semibold">{pairedParity.frFileName}</span>{' '}
                (FR) for structural &amp; functional accessibility parity (translation quality excluded).
              </p>
            </div>

            {onSwitchPairSide && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600 font-medium">Inspecting document:</span>
                <div className="inline-flex p-0.5 bg-slate-200 rounded-md">
                  <button
                    type="button"
                    onClick={() => onSwitchPairSide('en')}
                    className={`px-3 py-1 rounded font-semibold transition-colors ${
                      activePairSide === 'en'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    EN Version
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchPairSide('fr')}
                    className={`px-3 py-1 rounded font-semibold transition-colors ${
                      activePairSide === 'fr'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    FR Version
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/50 text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Parity Check</th>
                  <th className="py-2.5 px-4 font-medium">English PDF</th>
                  <th className="py-2.5 px-4 font-medium">French PDF</th>
                  <th className="py-2.5 px-4 font-medium">Detail</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pairedParity.parityChecks.map((chk) => (
                  <tr key={chk.id} className={chk.status === 'Mismatch' ? 'bg-red-50/40' : ''}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {chk.property}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{chk.enValue}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{chk.frValue}</td>
                    <td className="py-2.5 px-4 text-slate-700">{chk.detail}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <StatusIndicator
                        status={
                          chk.status === 'Match'
                            ? 'Pass'
                            : chk.status === 'Mismatch'
                              ? 'Fail'
                              : 'Needs Human Review'
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pairedParity.parityFindings.length > 0 && (
            <div className="p-4 border-t border-slate-200 bg-red-50/40 space-y-2">
              <div className="text-xs font-bold text-red-900">
                Parity Failures Detected ({pairedParity.parityFindings.length})
              </div>
              <ul className="space-y-1.5 text-xs text-red-950">
                {pairedParity.parityFindings.map((pf) => (
                  <li key={pf.id} className="bg-white border border-red-200 rounded px-3 py-2">
                    <span className="font-semibold">{pf.ruleTitle}:</span> {pf.whatsWrong}{' '}
                    <span className="text-slate-600 font-mono">
                      (WCAG {pf.wcagSC.join(', ')})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Overall Audit Verdict Banner (NEVER claims "Compliant" or "Passed" while unresolved reviews exist) */}
      <section
        aria-labelledby="overall-status-heading"
        className={`rounded-lg border p-5 flex flex-wrap items-center justify-between gap-4 ${
          hasFailures
            ? 'bg-red-50/70 border-red-200'
            : isAllVerifiedPass
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-amber-50/70 border-amber-200'
        }`}
      >
        <div className="flex items-start gap-3">
          {hasFailures ? (
            <ShieldAlert className="w-6 h-6 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
          ) : isAllVerifiedPass ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div>
            <h2 id="overall-status-heading" className="text-lg font-bold text-slate-900">
              {summary.overallStatus}
            </h2>
            <p className="mt-0.5 text-sm text-slate-700 flex flex-wrap items-center gap-1.5">
              <span>
                Audited <span className="font-medium">{profile.fileName}</span> ({profile.pageCount}{' '}
                page{profile.pageCount === 1 ? '' : 's'}) in{' '}
                <span className="font-mono tabular-nums">{report.durationMs} ms</span> ·
              </span>
              <LanguageBadge lang={profile.detectedLanguage} />
              <LanguagePackLabel pack={profile.languagePackUsed} />
              <span>
                · Threshold <span className="font-mono font-semibold">{report.confidenceThreshold}%</span>{' '}
                ·{' '}
                {report.aiChecksEnabled
                  ? `AI checks on (${report.aiPagesAnalyzed.length} page(s))`
                  : 'Browser-only deterministic audit'}
              </span>
            </p>
          </div>
        </div>

        {summary.unresolvedReviewCount > 0 && (
          <button
            type="button"
            onClick={onOpenReviewQueue}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded-md hover:bg-amber-200 transition-colors whitespace-nowrap shrink-0"
          >
            <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
            <span>Review Pending Items ({summary.unresolvedReviewCount})</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </section>

      {/* Primary KPI Grid: Separate Automated Pass/Fail, Needs Human Review + Resolved, and Severity */}
      <section aria-label="Audit summary metrics" className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-600">Automated Fail</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-red-700">
            {summary.automatedFailCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
            +{summary.humanConfirmedFailCount} human Fail
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-600">Automated Pass</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {summary.automatedPassCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
            +{summary.humanConfirmedPassCount} human Pass
          </div>
        </div>

        <div className="bg-amber-50/70 border border-amber-300 rounded-lg p-4 col-span-2 md:col-span-2 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-950">Needs Human Review</span>
            <span className="text-[11px] font-mono tabular-nums text-amber-800">
              {summary.resolvedReviewCount} / {summary.totalReviewItems} resolved
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-amber-900">
              {summary.unresolvedReviewCount}
            </span>
            <span className="text-[11px] text-amber-900 font-mono">
              Pass:{summary.humanConfirmedPassCount} · Fail:{summary.humanConfirmedFailCount} · N/A:{summary.humanConfirmedNaCount}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-600">Critical</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-red-800">
            {summary.bySeverity.Critical}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-600">Serious</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-orange-700">
            {summary.bySeverity.Serious}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-600">Moderate</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {summary.bySeverity.Moderate}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-600">Minor</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-700">
            {summary.bySeverity.Minor}
          </div>
        </div>
      </section>

      {/* Step 1: Document Profiler Summary */}
      <section aria-labelledby="doc-profile-heading" className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <h2 id="doc-profile-heading" className="text-sm font-semibold text-slate-900">
            Document Profiler
          </h2>
          <span className="text-xs font-mono text-slate-600 tabular-nums">
            PDF {profile.pdfVersion} · {formatBytes(profile.fileSizeBytes)} · {profile.pageCount} pages
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-sm">
          <div className="p-4 space-y-2">
            <div className="text-xs font-medium text-slate-500">Tagging & Structure</div>
            <div className="font-semibold text-slate-900">
              {profile.isTagged ? 'Tagged PDF' : 'Untagged PDF'}
            </div>
            <div className="text-xs text-slate-600 font-mono">
              MarkInfo={String(profile.markInfoMarked)} · StructTreeRoot={String(profile.hasStructTreeRoot)}
            </div>
          </div>

          <div className="p-4 space-y-2">
            <div className="text-xs font-medium text-slate-500">Forms, Embedded & JS</div>
            <div className="font-semibold text-slate-900">
              {profile.isXFA
                ? 'Dynamic XFA Form'
                : profile.hasAcroForm
                  ? `Static AcroForm (${profile.acroFormFieldCount} fields)`
                  : profile.isScannedOrImageOnly
                    ? 'Scanned / Image-Only Pages'
                    : 'Static Document'}
            </div>
            <div className="text-xs text-slate-600 font-mono">
              Embedded: {profile.embeddedFileNames.length} · Media: {profile.multimediaAnnotationCount} · JS: {profile.documentJsActionCount}
            </div>
          </div>

          <div className="p-4 space-y-2">
            <div className="text-xs font-medium text-slate-500">Language, Pack & Title</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <LanguageBadge lang={profile.detectedLanguage} />
              <LanguagePackLabel pack={profile.languagePackUsed} />
            </div>
            <div className="text-xs text-slate-600 font-mono truncate" title={profile.xmpTitle || profile.title || 'Missing'}>
              /Lang={profile.lang || 'missing'} · DisplayDocTitle={String(profile.displayDocTitle)} · pdfuaid={profile.pdfUaPart || 'none'}
            </div>
          </div>

          <div className="p-4 space-y-2">
            <div className="text-xs font-medium text-slate-500">Security & Bookmarks</div>
            <div className="font-semibold text-slate-900">
              {profile.isEncrypted
                ? profile.permissionsAllowAccessibility
                  ? 'Encrypted (AT Allowed)'
                  : 'Encrypted (Check AT Flag)'
                : 'Unencrypted'}
            </div>
            <div className="text-xs text-slate-600 font-mono">
              Outlines: {profile.outlineCount} · Scanned pages: {profile.scannedPageNumbers.length}
            </div>
          </div>
        </div>
      </section>

      {/* Form Fields Language & Tooltip Inspection Table */}
      {formFieldResults.length > 0 && (
        <section
          aria-labelledby="form-fields-table-heading"
          className="bg-white border border-slate-200 rounded-lg overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="form-fields-table-heading" className="text-sm font-semibold text-slate-900">
                Form Fields Language &amp; Accessibility Table ({formFieldResults.length} fields)
              </h2>
              <p className="text-xs text-slate-600">
                Displays detected language (EN / FR) per field alongside /T name, /TU tooltip,
                visible label, required flag, and JS alert actions.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 px-4 font-medium">Page</th>
                  <th className="py-2 px-4 font-medium">Lang</th>
                  <th className="py-2 px-4 font-medium">Visible Label</th>
                  <th className="py-2 px-4 font-medium">Field /T</th>
                  <th className="py-2 px-4 font-medium">Tooltip /TU</th>
                  <th className="py-2 px-4 font-medium">Type</th>
                  <th className="py-2 px-4 font-medium">Req</th>
                  <th className="py-2 px-4 font-medium text-right">JS Alerts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {formFieldResults.map((ff) => (
                  <tr
                    key={`${ff.pageNumber}-${ff.annotId}`}
                    className={ff.hasLanguageMismatch ? 'bg-red-50/40' : 'hover:bg-slate-50'}
                  >
                    <td className="py-2 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onJumpToPage(ff.pageNumber)}
                        className="text-blue-700 hover:underline font-semibold"
                      >
                        P{ff.pageNumber}
                      </button>
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <LanguageBadge lang={ff.detectedLanguage} />
                        {ff.hasLanguageMismatch && <LanguageMismatchBadge />}
                      </div>
                    </td>
                    <td className="py-2 px-4 font-medium text-slate-900">
                      {ff.nearbyLabel || <span className="text-slate-400 italic">No nearby text</span>}
                    </td>
                    <td className="py-2 px-4 font-mono text-slate-700">{ff.name || '—'}</td>
                    <td className="py-2 px-4 text-slate-800">
                      {ff.tu ? (
                        <div className="flex items-center gap-1.5">
                          <span>{ff.tu}</span>
                          {ff.tooltipLanguage !== 'UNKNOWN' && (
                            <span className="text-[10px] font-mono text-slate-500">
                              ({ff.tooltipLanguage})
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-red-700 font-semibold">Missing /TU</span>
                      )}
                    </td>
                    <td className="py-2 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {ff.fieldType}
                    </td>
                    <td className="py-2 px-4 font-mono whitespace-nowrap">
                      {ff.isRequired ? (
                        <span className="text-amber-900 font-semibold">Yes</span>
                      ) : (
                        <span className="text-slate-500">No</span>
                      )}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                      {ff.jsAlertCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* WCAG 2.1 Level AA Results & Automation Coverage Panel */}
      <section aria-labelledby="wcag-matrix-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="wcag-matrix-heading" className="text-lg font-bold text-slate-900">
              WCAG 2.1 Level A &amp; AA Coverage Matrix
            </h2>
            <p className="text-xs text-slate-600">
              Strictly WCAG 2.1 baseline (excludes 2.2-only criteria). Shows automation coverage
              and verification source. Click any criterion row to filter findings.
            </p>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            {wcagMatrix.length} criteria ({fullyAutoCount} Fully automated · {partlyAutoCount} Partly
            automated + review · {manualOnlyCount} Manual only)
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {PRINCIPLES.map((principle) => {
            const rows = wcagMatrix.filter((r) => r.principle === principle);
            return (
              <div
                key={principle}
                className="bg-white border border-slate-200 rounded-lg overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">{principle}</h3>
                  <span className="text-xs text-slate-600 font-mono tabular-nums">
                    {rows.filter((r) => r.status === 'Fail').length} Fail ·{' '}
                    {rows.filter((r) => r.status === 'Needs Human Review').length} Review ·{' '}
                    {rows.filter((r) => r.status === 'Pass').length} Pass
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3 font-medium">SC</th>
                        <th className="py-2 px-3 font-medium">Criterion</th>
                        <th className="py-2 px-3 font-medium">Coverage</th>
                        <th className="py-2 px-3 font-medium">Source</th>
                        <th className="py-2 px-3 font-medium text-right">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row) => (
                        <tr
                          key={row.sc}
                          onClick={() => onFilterByWcagSC(row.sc)}
                          className="hover:bg-slate-50 cursor-pointer transition-colors"
                        >
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                            {row.sc} ({row.level})
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">
                            <div className="font-medium">{row.title}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              EN {row.en301549} · 508 {row.section508.replace('E205.4 / ', '')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <CoverageClassificationLabel classification={row.coverageClassification} />
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <VerificationSourceLabel source={row.verificationSource} />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex justify-end">
                              <StatusIndicator status={row.status} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Rules Coverage & Matterhorn 1.1 Panel */}
      <section aria-labelledby="coverage-heading" className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="coverage-heading" className="text-sm font-semibold text-slate-900">
              Rules Coverage Panel — Matterhorn Protocol 1.1 &amp; PDF/UA-1
            </h2>
            <p className="text-xs text-slate-600">
              Transparent classification between Fully automated, Partly automated + review, and Manual-only checkpoints.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/50">
                <th className="py-2.5 px-4 font-medium">Checkpoint</th>
                <th className="py-2.5 px-4 font-medium">Description</th>
                <th className="py-2.5 px-4 font-medium">PDF/UA-1</th>
                <th className="py-2.5 px-4 font-medium">WCAG 2.1</th>
                <th className="py-2.5 px-4 font-medium">Coverage</th>
                <th className="py-2.5 px-4 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matterhornCoverage.map((cp) => (
                <tr key={cp.checkpoint} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                    {cp.checkpoint}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800">{cp.title}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                    Clause {cp.pdfuaClause}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                    {cp.wcagSC.join(', ')}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <CoverageClassificationLabel classification={cp.coverageClassification} />
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex justify-end">
                      <StatusIndicator status={cp.status} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Per-Page Breakdown */}
      <section aria-labelledby="pages-summary-heading" className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <h2 id="pages-summary-heading" className="text-sm font-semibold text-slate-900">
            Page-by-Page Structural Breakdown ({pageSummaries.length} pages)
          </h2>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 px-4 font-medium">Page</th>
                <th className="py-2 px-4 font-medium">Lang</th>
                <th className="py-2 px-4 font-medium">Size (pt)</th>
                <th className="py-2 px-4 font-medium text-right">Tags</th>
                <th className="py-2 px-4 font-medium text-right">Figures</th>
                <th className="py-2 px-4 font-medium text-right">Links</th>
                <th className="py-2 px-4 font-medium text-right">Fields</th>
                <th className="py-2 px-4 font-medium text-right">Issues / Review</th>
                <th className="py-2 px-4 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageSummaries.map((p) => (
                <tr key={p.pageNumber} className="hover:bg-slate-50">
                  <td className="py-2 px-4 font-mono font-semibold text-slate-800 tabular-nums">
                    Page {p.pageNumber}
                  </td>
                  <td className="py-2 px-4">
                    <LanguageBadge lang={p.detectedLanguage} />
                  </td>
                  <td className="py-2 px-4 font-mono text-slate-600 tabular-nums">
                    {Math.round(p.widthPt)} × {Math.round(p.heightPt)}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">{p.tagCount}</td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">{p.figureCount}</td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">{p.linkCount}</td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">{p.formFieldCount}</td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold">
                    {p.issueCount > 0 ? (
                      <span className="text-red-700">{p.issueCount}</span>
                    ) : (
                      <span className="text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />0
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onJumpToPage(p.pageNumber)}
                      className="text-blue-700 hover:underline font-medium whitespace-nowrap"
                    >
                      View Page
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
