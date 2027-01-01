import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ActivePage } from '../types';

export interface WorkspacePaneContextValue {
  isSplitView: boolean;
  paneRole: 'single' | 'primary' | 'companion';
  paneWidthPx: number;
  isCompactPane: boolean;      // true when isSplitView && (paneWidthPx === 0 || paneWidthPx < 1040)
  isUltraCompactPane: boolean; // true when isSplitView && paneWidthPx > 0 && paneWidthPx < 760
  activePage: ActivePage | null;
  companionPage: ActivePage | null;
}

const DEFAULT_PANE_CONTEXT: WorkspacePaneContextValue = {
  isSplitView: false,
  paneRole: 'single',
  paneWidthPx: 0,
  isCompactPane: false,
  isUltraCompactPane: false,
  activePage: null,
  companionPage: null,
};

const WorkspacePaneContext = createContext<WorkspacePaneContextValue>(DEFAULT_PANE_CONTEXT);

export interface WorkspacePaneProviderProps {
  isSplitView: boolean;
  paneRole: 'single' | 'primary' | 'companion';
  activePage: ActivePage | null;
  companionPage: ActivePage | null;
  className?: string;
  children: React.ReactNode;
}

function roundToBucket(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 0;
  return Math.round(width / 16) * 16;
}

export const WorkspacePaneProvider: React.FC<WorkspacePaneProviderProps> = ({
  isSplitView,
  paneRole,
  activePage,
  companionPage,
  className,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [paneWidthPx, setPaneWidthPx] = useState<number>(0);

  useEffect(() => {
    if (!isSplitView) {
      setPaneWidthPx((prev) => (prev === 0 ? prev : 0));
      return;
    }

    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const next = roundToBucket(el.clientWidth || el.getBoundingClientRect().width);
      setPaneWidthPx((prev) => (prev === next ? prev : next));
    };

    measure();

    if (typeof ResizeObserver === 'undefined') {
      const onResize = () => measure();
      window.addEventListener('resize', onResize, { passive: true });
      return () => window.removeEventListener('resize', onResize);
    }

    let rafId = 0;
    const ro = new ResizeObserver(() => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    });

    ro.observe(el);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [isSplitView]);

  const value = useMemo<WorkspacePaneContextValue>(() => {
    if (!isSplitView) {
      return {
        isSplitView: false,
        paneRole: 'single',
        paneWidthPx: 0,
        isCompactPane: false,
        isUltraCompactPane: false,
        activePage,
        companionPage,
      };
    }

    const isCompactPane = paneWidthPx === 0 || paneWidthPx < 1040;
    const isUltraCompactPane = paneWidthPx > 0 && paneWidthPx < 760;

    return {
      isSplitView: true,
      paneRole,
      paneWidthPx,
      isCompactPane,
      isUltraCompactPane,
      activePage,
      companionPage,
    };
  }, [isSplitView, paneRole, paneWidthPx, activePage, companionPage]);

  if (!isSplitView && !className) {
    return (
      <WorkspacePaneContext.Provider value={value}>
        {children}
      </WorkspacePaneContext.Provider>
    );
  }

  return (
    <WorkspacePaneContext.Provider value={value}>
      <div ref={containerRef} className={className || 'w-full min-w-0'}>
        {children}
      </div>
    </WorkspacePaneContext.Provider>
  );
};

export function useWorkspacePane(): WorkspacePaneContextValue {
  return useContext(WorkspacePaneContext);
}
