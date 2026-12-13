import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Info,
  MinusCircle,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  REVIEW_REASON_LABELS,
  type CoverageClassification,
  type FindingStatus,
  type ReviewReasonCode,
  type RuleMode,
  type Severity,
  type VerificationSource,
} from '../types/audit';

export function StatusIndicator({ status }: { status: FindingStatus }) {
  switch (status) {
    case 'Pass':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Pass</span>
        </span>
      );
    case 'Fail':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Fail</span>
        </span>
      );
    case 'Needs Human Review':
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-xs font-semibold text-amber-950 whitespace-nowrap shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-800 shrink-0" aria-hidden="true" />
          <span>Needs Human Review</span>
        </span>
      );
    case 'Not Applicable':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
          <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Not Applicable</span>
        </span>
      );
  }
}

export function ReviewReasonLabel({ code }: { code: ReviewReasonCode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded whitespace-nowrap shrink-0">
      <span>{REVIEW_REASON_LABELS[code]}</span>
      <span className="font-mono text-[10px] text-amber-700">({code})</span>
    </span>
  );
}

export function VerificationSourceLabel({ source }: { source: VerificationSource }) {
  if (source === 'Human-verified result') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 whitespace-nowrap shrink-0">
        <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Human-verified result</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
      <Cpu className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Automated result</span>
    </span>
  );
}

export function CoverageClassificationLabel({
  classification,
}: {
  classification: CoverageClassification;
}) {
  if (classification === 'Fully automated') {
    return <span className="text-xs font-semibold text-blue-700 whitespace-nowrap">Fully automated</span>;
  }
  if (classification === 'Partly automated + review') {
    return (
      <span className="text-xs font-semibold text-amber-800 whitespace-nowrap">
        Partly automated + review
      </span>
    );
  }
  return <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Manual only</span>;
}

export function SeverityIndicator({ severity }: { severity: Severity }) {
  switch (severity) {
    case 'Critical':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-800 whitespace-nowrap shrink-0">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Critical</span>
        </span>
      );
    case 'Serious':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-800 whitespace-nowrap shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Serious</span>
        </span>
      );
    case 'Moderate':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 whitespace-nowrap shrink-0">
          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Moderate</span>
        </span>
      );
    case 'Minor':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0">
          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Minor</span>
        </span>
      );
  }
}

export function AutomationModeLabel({ mode }: { mode: RuleMode }) {
  if (mode === 'automated') {
    return <span className="text-xs font-medium text-blue-700">Automated</span>;
  }
  if (mode === 'ai-assisted') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700">
        <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>AI-assisted</span>
      </span>
    );
  }
  return <span className="text-xs font-medium text-slate-600">Manual-only</span>;
}

export function LanguageBadge({
  lang,
}: {
  lang?: 'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN';
}) {
  const value = lang ?? 'UNKNOWN';
  const styles: Record<'EN' | 'FR' | 'BILINGUAL' | 'UNKNOWN', string> = {
    EN: 'bg-sky-50 text-sky-900 border-sky-300',
    FR: 'bg-indigo-50 text-indigo-900 border-indigo-300',
    BILINGUAL: 'bg-teal-50 text-teal-900 border-teal-300',
    UNKNOWN: 'bg-slate-100 text-slate-700 border-slate-300',
  };
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[11px] font-mono font-bold whitespace-nowrap shrink-0 ${styles[value]}`}
    >
      {value}
    </span>
  );
}

export function LanguagePackLabel({
  pack,
}: {
  pack?: 'en' | 'fr' | 'en+fr';
}) {
  if (!pack) return null;
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-700 whitespace-nowrap shrink-0">
      Pack: {pack}
    </span>
  );
}

export function LanguageMismatchBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-red-300 bg-red-50 text-[11px] font-semibold text-red-800 whitespace-nowrap shrink-0">
      <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>Lang Mismatch</span>
    </span>
  );
}

