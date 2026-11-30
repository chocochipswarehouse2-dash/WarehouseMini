import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface StickyTableScrollContainerProps {
  children: React.ReactNode;
  className?: string;
  /** Ruang cadangan di bagian bawah layar (mis. untuk pagination bar atau padding main). Default: 24px */
  bottomReserve?: number;
  /** Tinggi minimal kontainer tabel agar tetap nyaman dibaca di layar pendek. Default: 300px */
  minHeight?: number;
  /** Batas atas tinggi maksimal opsional (mis. 60vh pada tabel di dalam kartu ekspansi) */
  maxHeightCapPx?: number;
}

/**
 * Kontainer scroll tabel terukur otomatis terhadap viewport (setara Tabel Stok Produk / InventoryList).
 * Menghitung posisi Y aktual dari atas dokumen sehingga kontainer tabel pas sampai bawah layar
 * tanpa double-scroll jendela luar, dan mengunci seluruh <th> di <thead> secara cross-browser
 * (Chrome, Edge, Firefox, Safari macOS & iOS).
 */
export const StickyTableScrollContainer: React.FC<StickyTableScrollContainerProps> = ({
  children,
  className = '',
  bottomReserve = 24,
  minHeight = 300,
  maxHeightCapPx,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [measuredMaxHeight, setMeasuredMaxHeight] = useState<number | null>(null);

  const recalcHeight = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // Skip when hidden (display: none on inactive keep-alive tab or < md breakpoint)
    if (rect.width === 0 && rect.height === 0) return;

    const docTop = rect.top + window.scrollY;
    const viewportH = window.innerHeight || document.documentElement.clientHeight || 800;
    let available = Math.floor(viewportH - docTop - bottomReserve);
    if (typeof maxHeightCapPx === 'number' && maxHeightCapPx > 0) {
      available = Math.min(available, maxHeightCapPx);
    }
    const clamped = Math.max(minHeight, Math.min(available, Math.max(minHeight, viewportH - 80)));

    setMeasuredMaxHeight((prev) => (prev !== null && Math.abs(prev - clamped) <= 2 ? prev : clamped));
  }, [bottomReserve, minHeight, maxHeightCapPx]);

  useLayoutEffect(() => {
    recalcHeight();
    let rafId = window.requestAnimationFrame(recalcHeight);
    let resizeRafId = 0;

    const scheduleRecalc = () => {
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      resizeRafId = window.requestAnimationFrame(recalcHeight);
    };

    window.addEventListener('resize', scheduleRecalc, { passive: true });
    window.addEventListener('orientationchange', scheduleRecalc, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleRecalc);
      const el = containerRef.current;
      if (el) {
        ro.observe(el);
        const mainEl = el.closest('main');
        if (mainEl) ro.observe(mainEl);
        if (el.parentElement) ro.observe(el.parentElement);
      }
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      window.removeEventListener('resize', scheduleRecalc);
      window.removeEventListener('orientationchange', scheduleRecalc);
      if (ro) ro.disconnect();
    };
  }, [recalcHeight]);

  return (
    <div
      ref={containerRef}
      style={measuredMaxHeight ? { maxHeight: `${measuredMaxHeight}px` } : undefined}
      className={`wms-sticky-table-scroll w-full max-h-[calc(100dvh-340px)] overflow-auto relative ${className}`}
    >
      {children}
    </div>
  );
};
