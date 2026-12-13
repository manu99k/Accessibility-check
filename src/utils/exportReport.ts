import {
  REVIEW_REASON_LABELS,
  type AuditReport,
  type PairedParityReport,
} from '../types/audit';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value: string | number | boolean | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportReportJson(
  report: AuditReport,
  pairedParity?: PairedParityReport | null
): void {
  const baseName = report.profile.fileName.replace(/\.pdf$/i, '');
  const payload = pairedParity
    ? {
        ...report,
        pairedParity: {
          enFileName: pairedParity.enFileName,
          frFileName: pairedParity.frFileName,
          mismatchCount: pairedParity.mismatchCount,
          parityChecks: pairedParity.parityChecks,
          parityFindings: pairedParity.parityFindings,
        },
      }
    : report;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, `${baseName}-accessibility-audit.json`);
}

export function exportReportJiraCsv(
  report: AuditReport,
  pairedParity?: PairedParityReport | null
): void {
  const baseName = report.profile.fileName.replace(/\.pdf$/i, '');
  const headers = [
    'Summary',
    'Issue Type',
    'Priority',
    'Labels',
    'Component',
    'status',
    'detectedLanguage',
    'languagePackUsed',
    'hasLanguageMismatch',
    'needsHumanReview',
    'reviewReasonCode',
    'confidence',
    'reviewQuestion',
    'toolSuggestedVerdict',
    'reviewerDecision',
    'reviewerNote',
    'verificationSource',
    'Page',
    'Element Path',
    'WCAG 2.1 SC',
    'WCAG Level',
    'PDF/UA Clause',
    'Matterhorn Checkpoint',
    'EN 301 549',
    'Section 508',
    'Description',
  ];

  const priorityMap: Record<string, string> = {
    Critical: 'Highest',
    Serious: 'High',
    Moderate: 'Medium',
    Minor: 'Low',
  };

  const allFindings = pairedParity
    ? [...pairedParity.parityFindings, ...report.findings]
    : report.findings;

  const rows = allFindings.map((f) => {
    const summary = `[PDF A11y][${f.wcagSC.join(',')}] ${f.ruleTitle}${
      f.pageNumber ? ` (Page ${f.pageNumber})` : ''
    }`;
    const labels = [
      'pdf-accessibility',
      'wcag-2.1-aa',
      ...f.wcagSC.map((sc) => `wcag-${sc}`),
      f.detectedLanguage ? `lang-${f.detectedLanguage.toLowerCase()}` : '',
      f.languagePackUsed ? `pack-${f.languagePackUsed}` : '',
      f.hasLanguageMismatch ? 'lang-mismatch' : '',
      f.verificationSource === 'Human-verified result' ? 'human-verified' : 'automated',
      f.isAiAssisted ? 'ai-assisted-verify' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const desc = [
      `Verification Source: ${f.verificationSource}`,
      `Status: ${f.status}`,
      `Detected Language: ${f.detectedLanguage ?? 'UNKNOWN'} | Language Pack: ${f.languagePackUsed ?? 'en'}${
        f.hasLanguageMismatch ? ' (LANGUAGE MISMATCH)' : ''
      }`,
      f.reviewReasonCode ? `Review Reason: ${f.reviewReasonCode} (${REVIEW_REASON_LABELS[f.reviewReasonCode]})` : '',
      f.whyUnsure ? `Why Unsure: ${f.whyUnsure}` : '',
      f.reviewQuestion ? `Review Question: ${f.reviewQuestion}` : '',
      `What is wrong: ${f.whatsWrong}`,
      `Evidence: ${f.evidence}`,
      `User impact: ${f.userImpact}`,
      f.aiMeta ? `AI Reasoning (${f.aiMeta.confidence} ${f.aiMeta.confidenceScore}%): ${f.aiMeta.reasoning}` : '',
      f.reviewerDecision ? `Reviewer Decision: ${f.reviewerDecision}` : '',
      f.reviewerNote ? `Reviewer Note: ${f.reviewerNote}` : '',
      `Fix (Acrobat Pro): ${f.howToFix.acrobatPro}`,
      `Fix (Word): ${f.howToFix.word}`,
      `Fix (InDesign): ${f.howToFix.inDesign}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    return [
      summary,
      f.status === 'Fail' ? 'Bug' : 'Task',
      priorityMap[f.severity] ?? 'Medium',
      labels,
      f.category,
      f.status,
      f.detectedLanguage ?? 'UNKNOWN',
      f.languagePackUsed ?? report.profile.languagePackUsed,
      Boolean(f.hasLanguageMismatch),
      f.needsHumanReview,
      f.reviewReasonCode ?? '',
      `${f.confidence}%`,
      f.reviewQuestion ?? '',
      f.toolSuggestedVerdict,
      f.reviewerDecision ?? '',
      f.reviewerNote ?? '',
      f.verificationSource,
      f.pageNumber ?? 'Document',
      f.elementPath ?? '',
      f.wcagSC.join(', '),
      f.wcagLevel,
      f.pdfuaClause,
      f.matterhornCheckpoint,
      f.en301549Clause,
      f.section508Ref,
      desc,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `${baseName}-jira-issues.csv`);
}

export function exportReportHtml(
  report: AuditReport,
  pairedParity?: PairedParityReport | null
): void {
  const baseName = report.profile.fileName.replace(/\.pdf$/i, '');
  const reviewItems = report.findings.filter(
    (f) => f.needsHumanReview || Boolean(f.reviewerDecision)
  );
  const automatedOrConfirmed = report.findings.filter((f) => !f.needsHumanReview);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>PDF Accessibility Audit — ${escapeHtml(report.profile.fileName)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
  h1, h2, h3 { margin: 0 0 8px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
  .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; }
  .card .num { font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 28px; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #f8fafc; font-weight: 600; }
  .finding { border: 1px solid #cbd5e1; border-radius: 6px; padding: 14px; margin-bottom: 14px; break-inside: avoid; }
  .review-box { border: 1px solid #f59e0b; background: #fffbeb; border-radius: 6px; padding: 14px; margin-bottom: 14px; break-inside: avoid; }
  .mono { font-family: ui-monospace, monospace; font-size: 12px; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>PDF Accessibility Audit Report</h1>
  <div class="meta">
    File: <strong>${escapeHtml(report.profile.fileName)}</strong> ·
    Detected Lang: <strong>${escapeHtml(report.profile.detectedLanguage)}</strong> (Pack: <span class="mono">${escapeHtml(
      report.profile.languagePackUsed
    )}</span>, /Lang: <span class="mono">${escapeHtml(report.profile.lang || 'missing')}</span>) ·
    Audited: ${escapeHtml(new Date(report.auditedAt).toLocaleString())} ·
    Confidence Threshold: ${report.confidenceThreshold}% ·
    Overall Status: <strong>${escapeHtml(report.summary.overallStatus)}</strong>
  </div>

  <div class="grid">
    <div class="card"><div>Automated Pass / Fail</div><div class="num">${report.summary.automatedPassCount} / ${report.summary.automatedFailCount}</div></div>
    <div class="card"><div>Needs Human Review</div><div class="num">${report.summary.unresolvedReviewCount} unresolved (${report.summary.resolvedReviewCount} resolved)</div></div>
    <div class="card"><div>Human-Verified Pass / Fail</div><div class="num">${report.summary.humanConfirmedPassCount} / ${report.summary.humanConfirmedFailCount}</div></div>
    <div class="card"><div>Critical / Serious Active</div><div class="num">${report.summary.bySeverity.Critical} / ${report.summary.bySeverity.Serious}</div></div>
  </div>

  ${
    pairedParity
      ? `<h2>Paired EN vs FR Structural Parity (${pairedParity.mismatchCount} mismatch(es))</h2>
  <p class="meta">EN: ${escapeHtml(pairedParity.enFileName)} vs FR: ${escapeHtml(pairedParity.frFileName)}</p>
  <table>
    <thead><tr><th>Property</th><th>English PDF</th><th>French PDF</th><th>Detail</th><th>Status</th></tr></thead>
    <tbody>
      ${pairedParity.parityChecks
        .map(
          (c) =>
            `<tr><td>${escapeHtml(c.property)}</td><td class="mono">${escapeHtml(
              c.enValue
            )}</td><td class="mono">${escapeHtml(c.frValue)}</td><td>${escapeHtml(
              c.detail
            )}</td><td><strong>${escapeHtml(c.status)}</strong></td></tr>`
        )
        .join('')}
    </tbody>
  </table>`
      : ''
  }

  ${
    report.formFieldResults.length > 0
      ? `<h2>Form Fields Language Breakdown (${report.formFieldResults.length})</h2>
  <table>
    <thead><tr><th>Page</th><th>Lang</th><th>Visible Label</th><th>Field /T</th><th>Tooltip /TU</th><th>Type</th><th>Req</th></tr></thead>
    <tbody>
      ${report.formFieldResults
        .map(
          (ff) =>
            `<tr><td>P${ff.pageNumber}</td><td class="mono">${escapeHtml(ff.detectedLanguage)}${
              ff.hasLanguageMismatch ? ' (MISMATCH)' : ''
            }</td><td>${escapeHtml(ff.nearbyLabel || '-')}</td><td class="mono">${escapeHtml(
              ff.name || '-'
            )}</td><td>${escapeHtml(ff.tu || 'MISSING /TU')}</td><td class="mono">${escapeHtml(
              ff.fieldType
            )}</td><td>${ff.isRequired ? 'Yes' : 'No'}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>`
      : ''
  }

  <h2>Items Requiring Human Review (${reviewItems.length})</h2>
  <p class="meta">Includes unresolved review queue items and human-verified QA resolutions.</p>
  ${
    reviewItems.length === 0
      ? '<p>No items flagged for human review.</p>'
      : reviewItems
          .map(
            (f) => `
    <div class="review-box">
      <div><strong>${escapeHtml(f.status)}</strong> · ${escapeHtml(f.verificationSource)} · Lang: <span class="mono">${escapeHtml(
        f.detectedLanguage || 'UNKNOWN'
      )}</span> · Pack: <span class="mono">${escapeHtml(
        f.languagePackUsed || report.profile.languagePackUsed
      )}</span>${f.hasLanguageMismatch ? ' · <strong>LANGUAGE MISMATCH</strong>' : ''} · Reason: <strong>${escapeHtml(
        f.reviewReasonCode ? `${f.reviewReasonCode} (${REVIEW_REASON_LABELS[f.reviewReasonCode]})` : 'Review'
      )}</strong> · Confidence: <span class="mono">${f.confidence}%</span> · Suggested: ${escapeHtml(
        f.toolSuggestedVerdict
      )}</div>
      <h3>${escapeHtml(f.ruleTitle)}</h3>
      <div class="meta">WCAG ${escapeHtml(f.wcagSC.join(', '))} (${f.wcagLevel}) · Page: ${
        f.pageNumber ?? 'Document-wide'
      } · Path: <span class="mono">${escapeHtml(f.elementPath || '-')}</span></div>
      <p><strong>What the tool observed:</strong> ${escapeHtml(f.evidence)}</p>
      <p><strong>Why unsure:</strong> ${escapeHtml(f.whyUnsure || f.whatsWrong)}</p>
      <p><strong>Reviewer question:</strong> ${escapeHtml(f.reviewQuestion || '-')}</p>
      ${
        f.reviewerDecision
          ? `<p><strong>Human-verified decision:</strong> ${escapeHtml(f.reviewerDecision)}${
              f.reviewerNote ? ` — Note: ${escapeHtml(f.reviewerNote)}` : ''
            }</p>`
          : '<p><strong>Human-verified decision:</strong> Pending review</p>'
      }
    </div>`
          )
          .join('\n')
  }

  <h2>Automated & Confirmed Results (${automatedOrConfirmed.length})</h2>
  ${automatedOrConfirmed
    .map(
      (f) => `
    <div class="finding">
      <div><strong>${escapeHtml(f.status.toUpperCase())}</strong> · ${escapeHtml(f.verificationSource)} · ${escapeHtml(
        f.severity
      )} · Lang: <span class="mono">${escapeHtml(f.detectedLanguage || 'UNKNOWN')}</span> · Pack: <span class="mono">${escapeHtml(
        f.languagePackUsed || report.profile.languagePackUsed
      )}</span>${f.hasLanguageMismatch ? ' · <strong>LANGUAGE MISMATCH</strong>' : ''} · Confidence: <span class="mono">${
        f.confidence
      }%</span> · WCAG ${escapeHtml(f.wcagSC.join(', '))} (${f.wcagLevel}) · Matterhorn ${escapeHtml(
        f.matterhornCheckpoint
      )} · PDF/UA ${escapeHtml(f.pdfuaClause)}</div>
      <h3>${escapeHtml(f.ruleTitle)}</h3>
      <div class="meta">Page: ${f.pageNumber ?? 'Document-wide'} · Path: <span class="mono">${escapeHtml(
        f.elementPath || '-'
      )}</span></div>
      <p><strong>What is wrong:</strong> ${escapeHtml(f.whatsWrong)}</p>
      <p><strong>Evidence:</strong> <span class="mono">${escapeHtml(f.evidence)}</span></p>
      <p><strong>User impact:</strong> ${escapeHtml(f.userImpact)}</p>
      ${
        f.reviewerDecision
          ? `<p><strong>Human-verified note:</strong> ${escapeHtml(f.reviewerDecision)}${
              f.reviewerNote ? ` — ${escapeHtml(f.reviewerNote)}` : ''
            }</p>`
          : ''
      }
      <p><strong>How to fix (Acrobat Pro):</strong> ${escapeHtml(f.howToFix.acrobatPro)}</p>
      <p><strong>How to fix (Word / InDesign):</strong> Word: ${escapeHtml(f.howToFix.word)} | InDesign: ${escapeHtml(
        f.howToFix.inDesign
      )}</p>
    </div>`
    )
    .join('\n')}
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  triggerDownload(blob, `${baseName}-accessibility-report.html`);
}
