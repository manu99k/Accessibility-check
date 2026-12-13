import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, Eye, EyeOff, ZoomIn, ZoomOut } from 'lucide-react';
import type { AuditFinding, ReadingOrderItem } from '../types/audit';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfPageViewerProps {
  pdfBytes: Uint8Array | null;
  password?: string;
  pageNumber: number;
  totalPages: number;
  onChangePage: (page: number) => void;
  findingsOnPage: AuditFinding[];
  selectedFindingId: string | null;
  onSelectFinding: (finding: AuditFinding) => void;
  readingOrderItems?: ReadingOrderItem[];
  showReadingOrderPins?: boolean;
  selectedReadingOrderIndex?: number | null;
  onSelectReadingOrderItem?: (item: ReadingOrderItem) => void;
}

export function PdfPageViewer({
  pdfBytes,
  password,
  pageNumber,
  totalPages,
  onChangePage,
  findingsOnPage,
  selectedFindingId,
  onSelectFinding,
  readingOrderItems = [],
  showReadingOrderPins = false,
  selectedReadingOrderIndex = null,
  onSelectReadingOrderItem,
}: PdfPageViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const [showOverlays, setShowOverlays] = useState(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  });

  useEffect(() => {
    if (!pdfBytes) return;
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      try {
        setRenderError(null);
        loadingTask = pdfjsLib.getDocument({
          data: pdfBytes.slice(),
          password: password || undefined,
          verbosity: pdfjsLib.VerbosityLevel.ERRORS,
        });
        const pdfDoc = await loadingTask.promise;

        if (cancelled) return;
        const safePage = Math.max(1, Math.min(pdfDoc.numPages, pageNumber));
        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const fitWidth = 520 * zoom;
        const cssScale = fitWidth / baseVp.width;
        const viewport = page.getViewport({ scale: cssScale * dpr });

        const canvas = canvasRef.current;
        if (!canvas) return;

        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const cssW = Math.round(viewport.width / dpr);
        const cssH = Math.round(viewport.height / dpr);
        setCanvasSize({ width: cssW, height: cssH });

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({ canvas, canvasContext: ctx, viewport });
        await renderTask.promise;
        page.cleanup();
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Unable to render page preview.';
          if (!msg.includes('Rendering cancelled')) {
            setRenderError(msg);
          }
        }
      }
    };

    renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
      loadingTask?.destroy().catch(() => undefined);
    };
  }, [pdfBytes, password, pageNumber, zoom]);

  const boxedFindings = findingsOnPage.filter((f) => Boolean(f.boundingBox));

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
      {/* Toolbar */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => onChangePage(Math.max(1, pageNumber - 1))}
            aria-label="Previous PDF page"
            className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="px-2 text-xs font-mono tabular-nums text-slate-800">
            Page {pageNumber} / {totalPages}
          </span>
          <button
            type="button"
            disabled={pageNumber >= totalPages}
            onClick={() => onChangePage(Math.min(totalPages, pageNumber + 1))}
            aria-label="Next PDF page"
            className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowOverlays((v) => !v)}
            aria-pressed={showOverlays}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            {showOverlays ? (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Overlays ({boxedFindings.length})</span>
          </button>

          <button
            type="button"
            disabled={zoom <= 0.75}
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
            aria-label="Zoom out PDF preview"
            className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ZoomOut className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="text-xs font-mono tabular-nums text-slate-700 w-11 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            disabled={zoom >= 1.75}
            onClick={() => setZoom((z) => Math.min(1.75, Number((z + 0.25).toFixed(2))))}
            aria-label="Zoom in PDF preview"
            className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ZoomIn className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Canvas + Overlays Viewport */}
      <div className="p-4 bg-slate-100 overflow-auto max-h-[700px] flex justify-center">
        {renderError ? (
          <div className="p-6 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
            {renderError}
          </div>
        ) : (
          <div
            className="relative bg-white shadow-sm border border-slate-300 shrink-0"
            style={{ width: `${canvasSize.width}px`, height: `${canvasSize.height}px` }}
          >
            <canvas
              ref={canvasRef}
              style={{ width: `${canvasSize.width}px`, height: `${canvasSize.height}px` }}
              className="block"
              aria-label={`Rendered preview of PDF page ${pageNumber}`}
            />

            {showOverlays &&
              boxedFindings.map((finding, idx) => {
                const box = finding.boundingBox!;
                const isSelected = finding.id === selectedFindingId;
                const isFail = finding.status === 'Fail';
                const borderColor = isSelected
                  ? 'border-blue-700 bg-blue-500/20 ring-2 ring-blue-700 z-20'
                  : isFail
                    ? 'border-red-600 bg-red-500/15 hover:bg-red-500/25 z-10'
                    : 'border-amber-600 bg-amber-500/15 hover:bg-amber-500/25 z-10';
                const tagBg = isSelected
                  ? 'bg-blue-700 text-white'
                  : isFail
                    ? 'bg-red-700 text-white'
                    : 'bg-amber-700 text-white';

                return (
                  <button
                    key={finding.id}
                    type="button"
                    onClick={() => onSelectFinding(finding)}
                    aria-label={`Highlight finding ${idx + 1}: ${finding.ruleTitle} (${finding.status})`}
                    title={`${finding.status}: ${finding.ruleTitle}`}
                    className={`absolute border-2 transition-colors cursor-pointer text-left ${borderColor}`}
                    style={{
                      left: `${box.xPct}%`,
                      top: `${box.yPct}%`,
                      width: `${box.wPct}%`,
                      height: `${box.hPct}%`,
                    }}
                  >
                    <span
                      className={`absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded-t whitespace-nowrap ${tagBg}`}
                    >
                      #{idx + 1} · {finding.wcagSC[0] || finding.category}
                    </span>
                  </button>
                );
              })}

            {showReadingOrderPins &&
              readingOrderItems
                .filter((item) => Boolean(item.bbox))
                .map((item) => {
                  const box = item.bbox!;
                  const isSel = selectedReadingOrderIndex === item.index;
                  const ringCls = isSel
                    ? 'border-blue-700 bg-blue-500/15 ring-2 ring-blue-700 z-30'
                    : item.hasOrderWarning
                      ? 'border-amber-600 bg-amber-400/10 z-20'
                      : 'border-indigo-500/70 bg-indigo-500/5 hover:bg-indigo-500/15 z-20';
                  const badgeCls = isSel
                    ? 'bg-blue-700 text-white'
                    : item.hasOrderWarning
                      ? 'bg-amber-700 text-white'
                      : 'bg-indigo-700 text-white';

                  return (
                    <button
                      key={`ro-${item.pageNumber}-${item.index}`}
                      type="button"
                      onClick={() => onSelectReadingOrderItem?.(item)}
                      aria-label={`Reading order step ${item.index}: ${item.role} - ${item.snippet}`}
                      title={`#${item.index} <${item.role}>: ${item.snippet}`}
                      className={`absolute border border-dashed transition-colors cursor-pointer text-left ${ringCls}`}
                      style={{
                        left: `${box.xPct}%`,
                        top: `${box.yPct}%`,
                        width: `${box.wPct}%`,
                        height: `${box.hPct}%`,
                      }}
                    >
                      <span
                        className={`absolute -top-2.5 -left-2.5 min-w-5 h-5 px-1 rounded-full text-[10px] font-mono font-bold inline-flex items-center justify-center shadow-sm ${badgeCls}`}
                      >
                        {item.index}
                      </span>
                    </button>
                  );
                })}
          </div>
        )}
      </div>

      {/* Page overlay legend */}
      <div className="px-4 py-2 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          {boxedFindings.length > 0
            ? `${boxedFindings.length} spatial bounding box(es) on Page ${pageNumber}. Click an overlay to inspect.`
            : `No localized bounding-box overlays on Page ${pageNumber} (document-wide checks appear in the findings list).`}
        </span>
      </div>
    </div>
  );
}
