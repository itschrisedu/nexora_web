"use client";

import { useEffect, useLayoutEffect, useRef, useState, type TouchEvent } from 'react';
import { ExternalLink, FileText, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

interface RenderedPdfPage {
  pageNumber: number;
  src: string;
  isBlobUrl: boolean;
  width: number;
  height: number;
}

interface MobilePdfPagesViewerProps {
  pdfUrl: string;
  isVisible?: boolean;
  title?: string;
}

/**
 * Renderiza todas las páginas de un PDF (blob URL) en vertical sobre móvil,
 * evitando la limitación de los navegadores móviles que en <iframe> solo muestran la página 1.
 * En escritorio (lg >= 1024px) no ejecuta renderizado para dejar intacto el <iframe> nativo.
 */
export function MobilePdfPagesViewer({
  pdfUrl,
  isVisible = true,
  title = 'Previsualización PDF',
}: MobilePdfPagesViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const renderedBlobUrlsRef = useRef<string[]>([]);
  const pinchRef = useRef<{ initialDistance: number; initialZoom: number } | null>(null);
  const zoomRef = useRef(100);
  const pendingZoomAnchorRef = useRef<{
    ratioX: number;
    ratioY: number;
    focalViewportX: number;
    focalViewportY: number;
  } | null>(null);

  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const [pages, setPages] = useState<RenderedPdfPage[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [rendering, setRendering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);

  const applyAnchoredZoom = (
    targetZoom: number,
    focalClientX?: number,
    focalClientY?: number,
  ) => {
    const clampedZoom = Math.round(Math.min(250, Math.max(75, targetZoom)));
    if (clampedZoom === zoomRef.current) return;

    const scrollEl = scrollContainerRef.current;
    const contentEl = contentRef.current;

    if (scrollEl && contentEl) {
      const scrollRect = scrollEl.getBoundingClientRect();
      const contentRect = contentEl.getBoundingClientRect();

      const resolvedFocalX =
        focalClientX !== undefined
          ? focalClientX - scrollRect.left
          : scrollEl.clientWidth / 2;
      const resolvedFocalY =
        focalClientY !== undefined
          ? focalClientY - scrollRect.top
          : scrollEl.clientHeight / 2;

      const offsetInContentX = scrollRect.left + resolvedFocalX - contentRect.left;
      const offsetInContentY = scrollRect.top + resolvedFocalY - contentRect.top;

      pendingZoomAnchorRef.current = {
        ratioX: contentRect.width > 0 ? offsetInContentX / contentRect.width : 0.5,
        ratioY: contentRect.height > 0 ? offsetInContentY / contentRect.height : 0,
        focalViewportX: resolvedFocalX,
        focalViewportY: resolvedFocalY,
      };
    }

    zoomRef.current = clampedZoom;
    setZoom(clampedZoom);
  };

  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    if (!anchor) return;
    pendingZoomAnchorRef.current = null;

    const scrollEl = scrollContainerRef.current;
    const contentEl = contentRef.current;
    if (!scrollEl || !contentEl) return;

    const scrollRect = scrollEl.getBoundingClientRect();
    const contentRect = contentEl.getBoundingClientRect();

    const currentFocalClientX = contentRect.left + anchor.ratioX * contentRect.width;
    const currentFocalClientY = contentRect.top + anchor.ratioY * contentRect.height;

    const targetFocalClientX = scrollRect.left + anchor.focalViewportX;
    const targetFocalClientY = scrollRect.top + anchor.focalViewportY;

    scrollEl.scrollLeft += currentFocalClientX - targetFocalClientX;
    scrollEl.scrollTop += currentFocalClientY - targetFocalClientY;
  }, [zoom]);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 2) return;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const distance = Math.hypot(dx, dy);
    if (distance > 0) {
      pinchRef.current = { initialDistance: distance, initialZoom: zoomRef.current };
    }
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 2 || !pinchRef.current) return;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const currentDistance = Math.hypot(dx, dy);
    if (currentDistance <= 0) return;
    const ratio = currentDistance / pinchRef.current.initialDistance;
    const midClientX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
    const midClientY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    applyAnchoredZoom(pinchRef.current.initialZoom * ratio, midClientX, midClientY);
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  const revokeRenderedUrls = () => {
    renderedBlobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    renderedBlobUrlsRef.current = [];
  };

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(max-width: 1023px)');
    const syncViewport = () => setIsMobileViewport(mediaQuery.matches);
    syncViewport();
    mediaQuery.addEventListener('change', syncViewport);
    return () => mediaQuery.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    return () => {
      renderedBlobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      renderedBlobUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !isMobileViewport || !isVisible) return;

    const updateWidth = () => {
      const nextWidth = el.clientWidth;
      if (nextWidth > 0) {
        setContainerWidth((prev) => (Math.abs(prev - nextWidth) > 24 || prev === 0 ? nextWidth : prev));
      }
    };

    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isMobileViewport, isVisible]);

  useEffect(() => {
    if (!isMobileViewport || !pdfUrl || containerWidth <= 0) return;

    let cancelled = false;
    let loadingTask: { destroy: () => Promise<void> } | null = null;
    let pdfDocument: PDFDocumentProxy | null = null;

    const renderAllPages = async () => {
      setRendering(true);
      setErrorMsg(null);
      setTotalPages(0);
      setPages([]);
      revokeRenderedUrls();

      try {
        const response = await fetch(pdfUrl);
        const arrayBuffer = await response.arrayBuffer();
        if (cancelled) return;

        const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

        const task = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
        loadingTask = task;
        const doc = await task.promise;
        pdfDocument = doc;

        if (cancelled) {
          await doc.destroy();
          return;
        }

        setTotalPages(doc.numPages);
        const renderFactor = Math.min(Math.max(window.devicePixelRatio || 2, 2.5), 3);
        const targetCssWidth = Math.max(containerWidth - 20, 260);

        for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
          if (cancelled) break;

          const page = await doc.getPage(pageNum);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = (targetCssWidth / baseViewport.width) * renderFactor;
          const viewport = page.getViewport({ scale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));

          await page.render({ canvas, viewport }).promise;
          if (cancelled) {
            canvas.width = 0;
            canvas.height = 0;
            page.cleanup?.();
            break;
          }

          const imageSource = await new Promise<{ src: string; isBlobUrl: boolean }>((resolve) => {
            canvas.toBlob(
              (blob) => {
                if (blob) {
                  resolve({ src: URL.createObjectURL(blob), isBlobUrl: true });
                } else {
                  resolve({ src: canvas.toDataURL('image/png'), isBlobUrl: false });
                }
              },
              'image/png',
            );
          });

          canvas.width = 0;
          canvas.height = 0;
          page.cleanup?.();

          if (cancelled) {
            if (imageSource.isBlobUrl) URL.revokeObjectURL(imageSource.src);
            break;
          }

          if (imageSource.isBlobUrl) {
            renderedBlobUrlsRef.current.push(imageSource.src);
          }

          setPages((prev) => [
            ...prev,
            {
              pageNumber: pageNum,
              src: imageSource.src,
              isBlobUrl: imageSource.isBlobUrl,
              width: Math.floor(viewport.width),
              height: Math.floor(viewport.height),
            },
          ]);
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Error renderizando páginas PDF en móvil:', err);
          setErrorMsg('No se pudieron renderizar todas las páginas en la vista móvil.');
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    renderAllPages();

    return () => {
      cancelled = true;
      loadingTask?.destroy().catch(() => undefined);
      pdfDocument?.destroy().catch(() => undefined);
    };
  }, [pdfUrl, isMobileViewport, containerWidth]);

  return (
    <div
      ref={containerRef}
      aria-label={title}
      className="lg:hidden w-full h-full flex flex-col overflow-hidden"
    >
      {pages.length > 0 && (
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 bg-slate-200/80 dark:bg-slate-900/80 border-b border-[var(--border)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-bold text-[var(--muted-foreground)] truncate">
              {totalPages || pages.length}{' '}
              {(totalPages || pages.length) === 1 ? 'página' : 'páginas'}
            </span>
            {rendering && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 shrink-0">
                <Loader2 size={12} className="animate-spin" />
                Cargando...
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 bg-[var(--card)] border border-[var(--border)] rounded-xl px-1.5 py-0.5 shadow-2xs shrink-0">
            <button
              type="button"
              onClick={() => applyAnchoredZoom(zoomRef.current - 25)}
              disabled={zoom <= 75}
              className="p-1 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] transition-colors cursor-pointer disabled:opacity-35"
              title="Alejar zoom"
              aria-label="Alejar zoom"
            >
              <ZoomOut size={14} />
            </button>
            <button
              type="button"
              onClick={() => applyAnchoredZoom(100)}
              className="min-w-[40px] text-center text-[10px] font-extrabold text-[var(--foreground)] cursor-pointer hover:text-emerald-600 transition-colors"
              title="Restablecer zoom al 100%"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => applyAnchoredZoom(zoomRef.current + 25)}
              disabled={zoom >= 250}
              className="p-1 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] transition-colors cursor-pointer disabled:opacity-35"
              title="Acercar zoom"
              aria-label="Acercar zoom"
            >
              <ZoomIn size={14} />
            </button>
          </div>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        className="flex-1 w-full overflow-auto overscroll-contain touch-pan-x touch-pan-y px-2.5 pt-2.5 pb-20"
      >
        {rendering && pages.length === 0 && (
          <div className="min-h-[260px] flex flex-col items-center justify-center gap-2 text-center py-8">
            <Loader2 size={28} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold text-[var(--foreground)]">Cargando páginas del PDF...</p>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              Preparando previsualización completa para móvil
            </p>
          </div>
        )}

        {errorMsg && pages.length === 0 && (
          <div className="min-h-[240px] flex flex-col items-center justify-center gap-3 text-center px-4 py-8">
            <FileText size={34} className="text-[var(--muted-foreground)] opacity-40" />
            <p className="text-xs font-bold text-[var(--foreground)]">{errorMsg}</p>
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-sm"
            >
              <ExternalLink size={14} />
              Abrir documento PDF
            </a>
          </div>
        )}

        {pages.length > 0 && (
          <div
            ref={contentRef}
            className="space-y-3"
            style={{
              width: `${zoom}%`,
              marginLeft: zoom < 100 ? 'auto' : undefined,
              marginRight: zoom < 100 ? 'auto' : undefined,
            }}
          >
            {pages.map((page) => (
              <div
                key={page.pageNumber}
                className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="px-3 py-1 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-500">
                    Página {page.pageNumber} de {totalPages || pages.length}
                  </span>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={page.src}
                  alt={`${title} - Página ${page.pageNumber}`}
                  className="w-full h-auto block select-none"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
