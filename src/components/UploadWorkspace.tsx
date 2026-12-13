import { useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Download,
  FileUp,
  GitCompare,
  KeyRound,
  Languages,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TestTube2,
} from 'lucide-react';
import type { AuditProgress } from '../types/audit';
import {
  generateSampleBasicLayoutPdf,
  generateSampleBilingualFormPdf,
  generateSampleEnFormPdf,
  generateSampleEnFrPairPdfs,
  generateSampleFrFormPdf,
} from '../utils/samplePdfGenerator';

interface UploadWorkspaceProps {
  aiEnabled: boolean;
  onToggleAi: (enabled: boolean) => void;
  aiPageLimit: number;
  onChangeAiPageLimit: (limit: number) => void;
  confidenceThreshold: number;
  onChangeConfidenceThreshold: (threshold: number) => void;
  isAuditing: boolean;
  progress: AuditProgress | null;
  errorState: { code: string; message: string } | null;
  onSubmitFile: (file: File, password?: string) => void;
  onSubmitPairFiles: (enFile: File, frFile: File) => void;
  onRunSampleBasicLayout: () => void;
  onRunSampleEn: () => void;
  onRunSampleFr: () => void;
  onRunSampleBilingual: () => void;
  onRunSamplePair: () => void;
  onSubmitPassword: (password: string) => void;
  onClearError: () => void;
}

function downloadPdfBytes(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function UploadWorkspace({
  aiEnabled,
  onToggleAi,
  aiPageLimit,
  onChangeAiPageLimit,
  confidenceThreshold,
  onChangeConfidenceThreshold,
  isAuditing,
  progress,
  errorState,
  onSubmitFile,
  onSubmitPairFiles,
  onRunSampleBasicLayout,
  onRunSampleEn,
  onRunSampleFr,
  onRunSampleBilingual,
  onRunSamplePair,
  onSubmitPassword,
  onClearError,
}: UploadWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const enFileInputRef = useRef<HTMLInputElement>(null);
  const frFileInputRef = useRef<HTMLInputElement>(null);

  const [uploadMode, setUploadMode] = useState<'single' | 'paired'>('single');
  const [enPairFile, setEnPairFile] = useState<File | null>(null);
  const [frPairFile, setFrPairFile] = useState<File | null>(null);
  const [showSampleGuide, setShowSampleGuide] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');

  const handleFileChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    onClearError();
    onSubmitFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isAuditing) return;
    if (uploadMode === 'single') {
      handleFileChange(e.dataTransfer.files);
    } else if (e.dataTransfer.files.length >= 2) {
      onClearError();
      setEnPairFile(e.dataTransfer.files[0]);
      setFrPairFile(e.dataTransfer.files[1]);
    }
  };

  const handleDownloadSample = async (
    kind: 'layout' | 'en' | 'fr' | 'bilingual' | 'pair'
  ) => {
    if (kind === 'layout') {
      const res = await generateSampleBasicLayoutPdf();
      downloadPdfBytes(res.bytes, res.fileName);
    } else if (kind === 'en') {
      const res = await generateSampleEnFormPdf();
      downloadPdfBytes(res.bytes, res.fileName);
    } else if (kind === 'fr') {
      const res = await generateSampleFrFormPdf();
      downloadPdfBytes(res.bytes, res.fileName);
    } else if (kind === 'bilingual') {
      const res = await generateSampleBilingualFormPdf();
      downloadPdfBytes(res.bytes, res.fileName);
    } else {
      const pair = await generateSampleEnFrPairPdfs();
      downloadPdfBytes(pair.en.bytes, pair.en.fileName);
      setTimeout(() => downloadPdfBytes(pair.fr.bytes, pair.fr.fileName), 250);
    }
  };

  const needsPassword =
    errorState?.code === 'PASSWORD_REQUIRED' || errorState?.code === 'INCORRECT_PASSWORD';

  return (
    <section
      aria-labelledby="audit-upload-heading"
      className="bg-white border border-slate-200 rounded-lg p-6 md:p-8 space-y-6"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Upload & Dropzone */}
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1
                id="audit-upload-heading"
                className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900"
                style={{ textWrap: 'balance' }}
              >
                Standards-Based PDF Accessibility Audit
              </h1>
              <p className="mt-2 text-sm md:text-base text-slate-600 max-w-2xl leading-relaxed">
                Upload English, French, or Bilingual static PDFs &amp; AcroForms (or compare an
                EN + FR pair) against WCAG 2.1 Level AA, PDF/UA-1, Matterhorn 1.1, EN 301 549, and
                Section 508.
              </p>
            </div>
          </div>

          {/* Mode Tabs: Single PDF vs Paired EN + FR Forms */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Audit upload mode"
              className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-md"
            >
              <button
                type="button"
                role="tab"
                aria-selected={uploadMode === 'single'}
                disabled={isAuditing}
                onClick={() => setUploadMode('single')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  uploadMode === 'single'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Single PDF (EN / FR / Bilingual)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={uploadMode === 'paired'}
                disabled={isAuditing}
                onClick={() => setUploadMode('paired')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  uploadMode === 'paired'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Paired EN + FR Parity Check</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowSampleGuide((prev) => !prev)}
              aria-expanded={showSampleGuide}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showSampleGuide ? 'Hide Sample PDFs Guide' : 'Sample PDFs & Test Guide'}</span>
            </button>
          </div>

          {uploadMode === 'single' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isAuditing) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-lg p-7 text-center transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/60'
                  : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="sr-only"
                id="pdf-file-input"
                disabled={isAuditing}
                onChange={(e) => {
                  handleFileChange(e.target.files);
                  e.target.value = '';
                }}
              />
              <div className="mx-auto w-11 h-11 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-blue-700 mb-3">
                <FileUp className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-slate-900">
                Drag and drop a PDF file here, or select from your computer
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Auto-detects EN / FR / Bilingual documents, pages &amp; fields · Supports UTF-8 &amp; French accents (é è ê à ç œ « »)
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Select PDF File
                </button>
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSampleBasicLayout}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <TestTube2 className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                  <span>Sample Basic / Layout PDF</span>
                </button>
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSampleEn}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <TestTube2 className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
                  <span>Sample EN Form</span>
                </button>
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSampleFr}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Languages className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
                  <span>Sample FR Form</span>
                </button>
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSampleBilingual}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Languages className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  <span>Sample Bilingual Form</span>
                </button>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isAuditing) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-lg p-6 space-y-4 transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/60'
                  : 'border-slate-300 bg-slate-50/60'
              }`}
            >
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  Paired English &amp; French Form Structural Parity Check
                </p>
                <p className="text-xs text-slate-600">
                  Upload matching English and French versions of the same form to verify identical
                  field counts, control types, required flags, /TU tooltips, tab order, headings,
                  bookmarks, metadata, and alt text coverage (translation quality is excluded).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white border border-slate-200 rounded-md p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-900 font-mono">EN VERSION</span>
                    {enPairFile && (
                      <span className="text-[11px] font-mono text-emerald-700">Selected</span>
                    )}
                  </div>
                  <input
                    ref={enFileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="sr-only"
                    id="pair-en-input"
                    disabled={isAuditing}
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        onClearError();
                        setEnPairFile(e.target.files[0]);
                      }
                      e.target.value = '';
                    }}
                  />
                  <p className="text-xs text-slate-600 truncate">
                    {enPairFile ? enPairFile.name : 'No English PDF selected'}
                  </p>
                  <button
                    type="button"
                    disabled={isAuditing}
                    onClick={() => enFileInputRef.current?.click()}
                    className="w-full px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded hover:bg-slate-100"
                  >
                    Select English PDF
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-md p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-900 font-mono">FR VERSION</span>
                    {frPairFile && (
                      <span className="text-[11px] font-mono text-emerald-700">Selected</span>
                    )}
                  </div>
                  <input
                    ref={frFileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="sr-only"
                    id="pair-fr-input"
                    disabled={isAuditing}
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        onClearError();
                        setFrPairFile(e.target.files[0]);
                      }
                      e.target.value = '';
                    }}
                  />
                  <p className="text-xs text-slate-600 truncate">
                    {frPairFile ? frPairFile.name : 'No French PDF selected'}
                  </p>
                  <button
                    type="button"
                    disabled={isAuditing}
                    onClick={() => frFileInputRef.current?.click()}
                    className="w-full px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded hover:bg-slate-100"
                  >
                    Select French PDF
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isAuditing || !enPairFile || !frPairFile}
                  onClick={() => {
                    if (enPairFile && frPairFile) {
                      onSubmitPairFiles(enPairFile, frPairFile);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <GitCompare className="w-4 h-4" aria-hidden="true" />
                  <span>Compare EN &amp; FR Pair</span>
                </button>
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSamplePair}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <TestTube2 className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
                  <span>Audit Sample EN + FR Pair</span>
                </button>
              </div>
            </div>
          )}

          {isAuditing && progress && (
            <div
              role="status"
              aria-live="polite"
              className="border border-blue-200 bg-blue-50/70 rounded-lg p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-4 text-xs font-semibold text-blue-900">
                <span className="truncate">{progress.label}</span>
                <span className="font-mono tabular-nums shrink-0">{progress.percent}%</span>
              </div>
              <div className="w-full h-2 bg-blue-100 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all duration-150"
                  style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
                />
              </div>
            </div>
          )}

          {errorState && (
            <div
              role="alert"
              className="border border-red-200 bg-red-50 rounded-lg p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                {needsPassword ? (
                  <KeyRound className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="space-y-1 text-sm text-red-900">
                  <p className="font-semibold">
                    {needsPassword ? 'Password-Protected PDF' : 'Unable to Audit File'}
                  </p>
                  <p className="text-red-800">{errorState.message}</p>
                </div>
              </div>

              {needsPassword && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (passwordInput.trim()) {
                      onSubmitPassword(passwordInput);
                    }
                  }}
                  className="flex flex-wrap items-center gap-2 pt-1"
                >
                  <label htmlFor="pdf-password-input" className="sr-only">
                    PDF document password
                  </label>
                  <input
                    id="pdf-password-input"
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter PDF user password"
                    className="flex-1 min-w-48 px-3 py-2 text-sm bg-white border border-red-300 rounded-md text-slate-900 placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={!passwordInput.trim() || isAuditing}
                    className="px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    Unlock &amp; Audit
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Right: Settings, Confidence Threshold & AI Privacy Controls */}
        <div className="lg:col-span-5 border border-slate-200 bg-slate-50 rounded-lg p-5 space-y-4">
          {/* Confidence Threshold Setting */}
          <div className="pb-4 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="confidence-threshold-range"
                className="text-sm font-semibold text-slate-900 flex items-center gap-2"
              >
                <SlidersHorizontal className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>Confidence Threshold</span>
              </label>
              <span className="font-mono tabular-nums text-xs font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                {confidenceThreshold}%
              </span>
            </div>
            <input
              id="confidence-threshold-range"
              type="range"
              min={65}
              max={99}
              step={1}
              value={confidenceThreshold}
              onChange={(e) => onChangeConfidenceThreshold(Number(e.target.value))}
              className="w-full accent-blue-700 cursor-pointer"
            />
            <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
              <span>65%</span>
              <span>Default: 85%</span>
              <span>99%</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Any automated check whose confidence falls below{' '}
              <strong className="font-mono">{confidenceThreshold}%</strong> is routed to{' '}
              <strong className="text-amber-900">Needs Human Review</strong> (
              <span className="font-mono text-[11px]">LOW_CONFIDENCE</span>). Adjusting this
              updates active report results immediately.
            </p>
          </div>

          {/* AI-Assisted Toggle */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                <span>AI-assisted checks</span>
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Optional Gemini visual &amp; semantic inspection for alt-text quality, reading order,
                contrast estimates (1.4.3 / 1.4.11), and label clarity.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={aiEnabled}
              aria-label="Toggle AI-assisted checks"
              disabled={isAuditing}
              onClick={() => onToggleAi(!aiEnabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50 ${
                aiEnabled ? 'bg-blue-700' : 'bg-slate-300'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                  aiEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {!aiEnabled ? (
            <div className="flex items-start gap-2.5 p-3.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700">
              <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-slate-900">100% Browser-Only Mode Active</p>
                <p className="mt-0.5 text-slate-600">
                  When off, zero document bytes, text, or images leave your browser. All
                  deterministic EN &amp; FR language-pack checks run locally.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                role="note"
                className="flex items-start gap-2.5 p-3.5 bg-amber-50 border border-amber-300 rounded-md text-xs text-amber-950"
              >
                <ShieldCheck className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Confidentiality Notice: External AI Processing</p>
                  <p className="mt-0.5 leading-relaxed">
                    Rendered page images and extracted text/structure summaries are sent to Gemini
                    for AI-assisted review. Do not enable this toggle for confidential, PII, or
                    NDA-restricted documents unless authorized. AI findings are always flagged as{' '}
                    <strong>Needs Human Review</strong> (<span className="font-mono">AI_JUDGMENT</span>).
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <label
                  htmlFor="ai-page-limit"
                  className="text-xs font-medium text-slate-700"
                >
                  Pages to analyze with Gemini
                </label>
                <select
                  id="ai-page-limit"
                  value={aiPageLimit}
                  disabled={isAuditing}
                  onChange={(e) => onChangeAiPageLimit(Number(e.target.value))}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 font-medium"
                >
                  <option value={3}>First 3 pages</option>
                  <option value={5}>First 5 pages</option>
                  <option value={10}>First 10 pages</option>
                  <option value={25}>Up to 25 pages</option>
                </select>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">Editable Language Packs (EN / FR)</p>
            <p>
              Rules run dynamically with <span className="font-mono">en.json</span> and{' '}
              <span className="font-mono">fr.json</span> dictionaries per document, page, and
              field—flagging wrong-language tooltips, accented Label-in-Name mismatches, vague field
              names, JS validation alerts, and EN/FR parity issues.
            </p>
          </div>
        </div>
      </div>

      {/* Expandable Sample PDFs & Bilingual Testing Help Panel */}
      {showSampleGuide && (
        <section
          aria-labelledby="sample-pdfs-guide-heading"
          className="border border-slate-200 bg-slate-50/70 rounded-lg p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <h2 id="sample-pdfs-guide-heading" className="text-sm font-bold text-slate-900">
                Sample PDFs &amp; Bilingual QA Test Guide
              </h2>
              <p className="text-xs text-slate-600">
                Generate, audit immediately, or download synthetic test PDFs containing intentional
                English, French, Bilingual, and Paired Parity defects. Dynamic XFA PDFs show
                &ldquo;Dynamic form: not supported yet&rdquo; in either language.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
            <div className="bg-white border border-blue-200 rounded-md p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">0. Basic &amp; Layout</span>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200">
                    TAGS
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tagged PDF with logo <span className="font-mono">&lt;Figure&gt;</span> inside a{' '}
                  <span className="font-mono">&lt;Table&gt;</span> (missing Alt), two{' '}
                  <span className="font-mono">&lt;H1&gt;</span>s on the same line, and skipped{' '}
                  <span className="font-mono">&lt;H3&gt;</span>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSampleBasicLayout}
                  className="flex-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800 disabled:opacity-50"
                >
                  Run Audit
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSample('layout')}
                  title="Download Sample Basic / Layout PDF"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-md p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">1. English AcroForm</span>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200">
                    EN
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Includes vague <span className="font-mono">Text1</span> /{' '}
                  <span className="font-mono">Button1</span>, bare &ldquo;Submit&rdquo;, asterisk-only
                  required, missing Date format hint, generic link, and JS <span className="font-mono">app.alert</span>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSampleEn}
                  className="flex-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800 disabled:opacity-50"
                >
                  Run Audit
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSample('en')}
                  title="Download Sample EN PDF"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-md p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">2. French AcroForm</span>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-900 border border-indigo-200">
                    FR
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tests French accents (<span className="font-mono">Prénom</span>,{' '}
                  <span className="font-mono">Numéro de téléphone</span>), EN tooltip on FR field,
                  <span className="font-mono">Texte1</span>/<span className="font-mono">Bouton1</span>,
                  <span className="font-mono">Statut civil</span> Yes/No mismatch, and French JS alert.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSampleFr}
                  className="flex-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800 disabled:opacity-50"
                >
                  Run Audit
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSample('fr')}
                  title="Download Sample FR PDF"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-md p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">3. Bilingual EN + FR</span>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-900 border border-teal-200">
                    BILINGUAL
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Side-by-side EN &amp; FR fields in one PDF. Verifies per-field language detection,
                  2.5.3 Label in Name, and cross-language <span className="font-mono">/TU</span> mismatch on{' '}
                  <span className="font-mono">Courriel</span>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSampleBilingual}
                  className="flex-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800 disabled:opacity-50"
                >
                  Run Audit
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSample('bilingual')}
                  title="Download Sample Bilingual PDF"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-md p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">4. Paired EN &amp; FR Set</span>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                    PAIR
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Compares separate EN (5 fields) and FR (4 fields) versions: catches missing FR{' '}
                  <span className="font-mono">/TU</span> on <span className="font-mono">Courriel</span>,
                  missing Required flag, and missing <span className="font-mono">/Tabs /S</span>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={onRunSamplePair}
                  className="flex-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800 disabled:opacity-50"
                >
                  Run Pair
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSample('pair')}
                  title="Download Sample EN + FR Pair PDFs"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>2 PDFs</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </section>
  );
}
