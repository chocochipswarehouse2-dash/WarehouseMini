import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface StickyTableScrollContainerProps {
  children: React.ReactNode;
  className?: string;
  /** Dipertahankan untuk kompatibilitas props pemanggil (tidak membatasi tinggi tabel utama). */
  bottomReserve?: number;
  /** Dipertahankan untuk kompatibilitas props pemanggil. */
  minHeight?: number;
  /**
   * Jika diisi (mis. tabel di dalam kartu ekspansi riwayat), aktifkan mode kontainer
   * scroll internal terbatas setinggi `maxHeightCapPx`.
   * Jika TIDAK diisi (default seluruh tabel utama Pesanan Saya), tabel tampil penuh mengikuti
   * scroll halaman sehingga seluruh toolbar/filter ikut ter-scroll ke atas dan HANYA header tabel
   * (`<thead>`) yang menempel di bawah bar navigasi atas.
   */
  maxHeightCapPx?: number;
}

/**
 * Mengukur tinggi bar navigasi atas yang sticky (`DesktopWorkspaceTabBar` di desktop >=1024px
 * atau mobile `<header>` di <1024px) agar header tabel menempel presisi tepat di bawahnya.
 */
function measureStickyTopbarHeight(): number {
  if (typeof document === 'undefined') return 45;
  const bars = document.querySelectorAll<HTMLElement>('[data-wms-sticky-topbar="true"]');
  let topOffset = 0;
  bars.forEach((bar) => {
    const rect = bar.getBoundingClientRect();
    if (rect.height > 0 && rect.width > 0) {
      topOffset = Math.max(topOffset, Math.round(rect.height));
    }
  });
  return topOffset;
}

/**
 * Kontainer Sticky Table Header:
 * - Mode Default (Viewport Sticky): Tanpa inner vertical scrollbar. Seluruh bagian atas halaman
 *   (tab kanal, judul, tab status, kolom pencarian, tombol aksi) ikut ter-scroll ke atas sehingga
 *   90%+ layar lega untuk baris data, dan HANYA header tabel (`<thead>`) yang menempel di atas.
 *   • Saat lebar tabel muat di layar (desktop normal): 100% native CSS `position: sticky` (`overflow-x: clip`).
 *   • Saat layar sempit / split-pane membutuhkan scroll horizontal: otomatis beralih ke `overflow-x: auto`
 *     dengan translasi `thead` sinkron `requestAnimationFrame` agar header tetap menempel di atas.
 * - Mode Boxed (`maxHeightCapPx` diset): Kontainer scroll internal dengan `thead` sticky `top: 0`.
 */
export const StickyTableScrollContainer: React.FC<StickyTableScrollContainerProps> = ({
  children,
  className = '',
  maxHeightCapPx,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isBoxedMode = typeof maxHeightCapPx === 'number' && maxHeightCapPx > 0;
  const [stickyTopPx, setStickyTopPx] = useState<number>(() => measureStickyTopbarHeight());
  const [needsHorizontalScroll, setNeedsHorizontalScroll] = useState<boolean>(false);

  const measureLayout = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;

    if (!isBoxedMode) {
      const scrollPane = el.closest<HTMLElement>('[data-wms-scroll-pane="true"]');
      const nextTop = scrollPane ? 0 : measureStickyTopbarHeight();
      setStickyTopPx((prev) => (prev === nextTop ? prev : nextTop));

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const tableEl = el.querySelector<HTMLTableElement>(':scope > table');
      if (tableEl) {
        // Deteksi apakah tabel benar-benar melebihi lebar kontainer (tablet sempit / split-pane)
        const tableRectWidth = Math.ceil(tableEl.scrollWidth);
        const containerWidth = Math.floor(el.clientWidth);
        const overflow = tableRectWidth > containerWidth + 2;
        setNeedsHorizontalScroll((prev) => (prev === overflow ? prev : overflow));
      }
    }
  }, [isBoxedMode]);

  useLayoutEffect(() => {
    if (isBoxedMode) return;
    measureLayout();
    const rafId = window.requestAnimationFrame(measureLayout);
    let resizeRaf = 0;

    const scheduleMeasure = () => {
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      resizeRaf = window.requestAnimationFrame(measureLayout);
    };

    window.addEventListener('resize', scheduleMeasure, { passive: true });
    window.addEventListener('orientationchange', scheduleMeasure, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleMeasure);
      const el = containerRef.current;
      if (el) {
        ro.observe(el);
        const tableEl = el.querySelector(':scope > table');
        if (tableEl) ro.observe(tableEl);
        const mainEl = el.closest('main');
        if (mainEl) ro.observe(mainEl);
      }
      document.querySelectorAll<HTMLElement>('[data-wms-sticky-topbar="true"]').forEach((bar) => {
        ro?.observe(bar);
      });
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('orientationchange', scheduleMeasure);
      if (ro) ro.disconnect();
    };
  }, [isBoxedMode, measureLayout]);

  // Fallback translasi thead vertikal saat layar sempit memerlukan overflow-x-auto
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const thead = el.querySelector<HTMLTableSectionElement>(':scope > table > thead');
    if (!thead) return;

    if (isBoxedMode || !needsHorizontalScroll) {
      thead.style.transform = '';
      return;
    }

    const scrollPane = el.closest<HTMLElement>('[data-wms-scroll-pane="true"]');

    let rafId = 0;
    const syncTheadPosition = () => {
      rafId = 0;
      const tableEl = el.querySelector<HTMLTableElement>(':scope > table');
      if (!tableEl) return;
      const tableRect = tableEl.getBoundingClientRect();
      if (tableRect.width === 0 && tableRect.height === 0) return;

      const theadHeight = thead.offsetHeight || 40;
      const maxOffset = Math.max(0, tableRect.height - theadHeight);
      const anchorTop = scrollPane ? scrollPane.getBoundingClientRect().top : stickyTopPx;
      const rawOffset = anchorTop - tableRect.top;
      const clampedOffset = Math.max(0, Math.min(rawOffset, maxOffset));
      thead.style.transform = clampedOffset > 0.5 ? `translate3d(0, ${clampedOffset}px, 0)` : '';
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(syncTheadPosition);
      }
    };

    syncTheadPosition();
    const scrollTarget: Window | HTMLElement = scrollPane || window;
    scrollTarget.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      scrollTarget.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      thead.style.transform = '';
    };
  }, [isBoxedMode, needsHorizontalScroll, stickyTopPx]);

  if (isBoxedMode) {
    return (
      <div
        ref={containerRef}
        style={{ maxHeight: `${maxHeightCapPx}px` }}
        className={`wms-sticky-table-box w-full relative ${className}`}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{ ['--wms-sticky-top' as string]: `${stickyTopPx}px` }}
      className={`${
        needsHorizontalScroll ? 'wms-sticky-table-hscroll' : 'wms-sticky-table-viewport'
      } w-full relative ${className}`}
    >
      {children}
    </div>
  );
};
